-- Add success logging table to the existing BC integration schema
-- This extends the change tracking schema with success logging capabilities

-- Success log table for tracking successful operations
CREATE TABLE IF NOT EXISTS bc_success_log (
    success_id SERIAL PRIMARY KEY,
    success_type VARCHAR(50) NOT NULL,
    success_data JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for better performance
CREATE INDEX IF NOT EXISTS idx_bc_success_log_type ON bc_success_log(success_type);
CREATE INDEX IF NOT EXISTS idx_bc_success_log_created_at ON bc_success_log(created_at);
CREATE INDEX IF NOT EXISTS idx_bc_success_log_type_time ON bc_success_log(success_type, created_at);

-- View for success/error analysis
CREATE OR REPLACE VIEW bc_operations_summary AS
SELECT 
    'success' as operation_type,
    success_type as operation_subtype,
    COUNT(*) as count,
    DATE_TRUNC('hour', created_at) as hour_bucket,
    MIN(created_at) as first_occurrence,
    MAX(created_at) as last_occurrence
FROM bc_success_log 
WHERE created_at > NOW() - INTERVAL '48 hours'
GROUP BY success_type, DATE_TRUNC('hour', created_at)

UNION ALL

SELECT 
    'error' as operation_type,
    error_type as operation_subtype,
    COUNT(*) as count,
    DATE_TRUNC('hour', created_at) as hour_bucket,
    MIN(created_at) as first_occurrence,
    MAX(created_at) as last_occurrence
FROM bc_error_log 
WHERE created_at > NOW() - INTERVAL '48 hours'
GROUP BY error_type, DATE_TRUNC('hour', created_at)

ORDER BY hour_bucket DESC, operation_type, count DESC;

-- Function to clean up old success logs
CREATE OR REPLACE FUNCTION cleanup_bc_success_logs()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    -- Delete success logs older than 30 days
    DELETE FROM bc_success_log 
    WHERE created_at < NOW() - INTERVAL '30 days';
    
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- Function to get comprehensive operation statistics
CREATE OR REPLACE FUNCTION get_bc_operation_stats(hours_back INTEGER DEFAULT 24)
RETURNS TABLE (
    operation_type TEXT,
    operation_subtype TEXT,
    total_count BIGINT,
    success_rate NUMERIC,
    avg_per_hour NUMERIC,
    last_occurrence TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    WITH success_stats AS (
        SELECT 
            success_type,
            COUNT(*) as success_count,
            MAX(created_at) as last_success
        FROM bc_success_log 
        WHERE created_at > NOW() - INTERVAL '1 hour' * hours_back
        GROUP BY success_type
    ),
    error_stats AS (
        SELECT 
            error_type,
            COUNT(*) as error_count,
            MAX(created_at) as last_error
        FROM bc_error_log 
        WHERE created_at > NOW() - INTERVAL '1 hour' * hours_back
        GROUP BY error_type
    ),
    combined_stats AS (
        SELECT 
            COALESCE(s.success_type, e.error_type) as op_type,
            COALESCE(s.success_count, 0) as successes,
            COALESCE(e.error_count, 0) as errors,
            GREATEST(
                COALESCE(s.last_success, '1970-01-01'::timestamp with time zone),
                COALESCE(e.last_error, '1970-01-01'::timestamp with time zone)
            ) as last_op
        FROM success_stats s
        FULL OUTER JOIN error_stats e ON s.success_type = e.error_type
    )
    SELECT 
        'BC Operation'::TEXT,
        op_type::TEXT,
        (successes + errors)::BIGINT,
        CASE 
            WHEN (successes + errors) = 0 THEN 0::NUMERIC
            ELSE (successes::NUMERIC / (successes + errors) * 100)::NUMERIC(5,2)
        END,
        ((successes + errors)::NUMERIC / hours_back)::NUMERIC(10,2),
        last_op
    FROM combined_stats
    WHERE (successes + errors) > 0
    ORDER BY (successes + errors) DESC;
END;
$$ LANGUAGE plpgsql;

-- Add comments for documentation
COMMENT ON TABLE bc_success_log IS 'Tracks successful BuildingConnected operations for monitoring and analysis';
COMMENT ON COLUMN bc_success_log.success_type IS 'Type of successful operation (api_success, database_success, project_created, etc.)';
COMMENT ON COLUMN bc_success_log.success_data IS 'JSON data containing operation details and metadata';
COMMENT ON VIEW bc_operations_summary IS 'Hourly summary view of both successful and failed operations';
COMMENT ON FUNCTION cleanup_bc_success_logs() IS 'Cleans up success logs older than 30 days';
COMMENT ON FUNCTION get_bc_operation_stats(INTEGER) IS 'Returns comprehensive operation statistics with success rates';
