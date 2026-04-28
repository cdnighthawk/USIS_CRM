-- Database schema for BuildingConnected change tracking and automation
-- Add these tables to your CRMDB database

-- Table to track changes in BuildingConnected projects
CREATE TABLE IF NOT EXISTS bc_project_changes (
    change_id SERIAL PRIMARY KEY,
    bc_id VARCHAR NOT NULL,
    project_id INTEGER REFERENCES projects(project_id),
    change_type VARCHAR(50) NOT NULL, -- 'created', 'updated', 'status_change', 'due_date_change', 'addendum'
    field_name VARCHAR(100), -- specific field that changed
    old_value TEXT, -- previous value (JSON for complex data)
    new_value TEXT, -- new value (JSON for complex data)
    change_source VARCHAR(50) DEFAULT 'bc_api', -- 'bc_api', 'manual', 'system'
    detected_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    processed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Table to track BC sync operations
CREATE TABLE IF NOT EXISTS bc_sync_log (
    sync_id SERIAL PRIMARY KEY,
    sync_type VARCHAR(50) NOT NULL, -- 'scheduled', 'manual', 'startup'
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    completed_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(20) NOT NULL, -- 'running', 'completed', 'failed'
    total_opportunities INTEGER DEFAULT 0,
    new_projects INTEGER DEFAULT 0,
    updated_projects INTEGER DEFAULT 0,
    errors_count INTEGER DEFAULT 0,
    error_details JSONB,
    sync_duration_ms INTEGER,
    api_response_time_ms INTEGER,
    last_updated_bc_id VARCHAR,
    notes TEXT
);

-- Table to store BC opportunity snapshots for change detection
CREATE TABLE IF NOT EXISTS bc_opportunity_snapshots (
    snapshot_id SERIAL PRIMARY KEY,
    bc_id VARCHAR NOT NULL,
    opportunity_data JSONB NOT NULL, -- Full opportunity data from BC API
    data_hash VARCHAR(64) NOT NULL, -- SHA256 hash for quick change detection
    captured_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    UNIQUE(bc_id, data_hash)
);

-- Table for BC polling configuration and status
CREATE TABLE IF NOT EXISTS bc_polling_config (
    config_id SERIAL PRIMARY KEY,
    is_enabled BOOLEAN DEFAULT true,
    poll_interval_hours INTEGER DEFAULT 2,
    last_poll_at TIMESTAMP WITH TIME ZONE,
    next_poll_at TIMESTAMP WITH TIME ZONE,
    consecutive_failures INTEGER DEFAULT 0,
    max_failures_before_disable INTEGER DEFAULT 5,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_bc_project_changes_bc_id ON bc_project_changes(bc_id);
CREATE INDEX IF NOT EXISTS idx_bc_project_changes_project_id ON bc_project_changes(project_id);
CREATE INDEX IF NOT EXISTS idx_bc_project_changes_type ON bc_project_changes(change_type);
CREATE INDEX IF NOT EXISTS idx_bc_project_changes_detected_at ON bc_project_changes(detected_at);

CREATE INDEX IF NOT EXISTS idx_bc_sync_log_started_at ON bc_sync_log(started_at);
CREATE INDEX IF NOT EXISTS idx_bc_sync_log_status ON bc_sync_log(status);

CREATE INDEX IF NOT EXISTS idx_bc_snapshots_bc_id ON bc_opportunity_snapshots(bc_id);
CREATE INDEX IF NOT EXISTS idx_bc_snapshots_captured_at ON bc_opportunity_snapshots(captured_at);
CREATE INDEX IF NOT EXISTS idx_bc_snapshots_hash ON bc_opportunity_snapshots(data_hash);

CREATE INDEX IF NOT EXISTS idx_projects_bc_id ON projects(bc_id);
CREATE INDEX IF NOT EXISTS idx_projects_updated_at ON projects(updated_at);

-- Update trigger for projects table to track manual changes
CREATE OR REPLACE FUNCTION track_project_manual_changes()
RETURNS TRIGGER AS $$
BEGIN
    -- Only track changes for BC projects (those with bc_id)
    IF NEW.bc_id IS NOT NULL AND OLD IS DISTINCT FROM NEW THEN
        -- Insert change record for significant fields
        IF OLD.submission_state IS DISTINCT FROM NEW.submission_state THEN
            INSERT INTO bc_project_changes (bc_id, project_id, change_type, field_name, old_value, new_value, change_source)
            VALUES (NEW.bc_id, NEW.project_id, 'status_change', 'submission_state', OLD.submission_state, NEW.submission_state, 'manual');
        END IF;
        
        IF OLD.due_date IS DISTINCT FROM NEW.due_date OR OLD.due_at IS DISTINCT FROM NEW.due_at THEN
            INSERT INTO bc_project_changes (bc_id, project_id, change_type, field_name, old_value, new_value, change_source)
            VALUES (NEW.bc_id, NEW.project_id, 'due_date_change', 'due_date', 
                   COALESCE(OLD.due_date::text, OLD.due_at::text), 
                   COALESCE(NEW.due_date::text, NEW.due_at::text), 'manual');
        END IF;
        
        IF OLD.name IS DISTINCT FROM NEW.name THEN
            INSERT INTO bc_project_changes (bc_id, project_id, change_type, field_name, old_value, new_value, change_source)
            VALUES (NEW.bc_id, NEW.project_id, 'updated', 'name', OLD.name, NEW.name, 'manual');
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger
DROP TRIGGER IF EXISTS trigger_track_project_changes ON projects;
CREATE TRIGGER trigger_track_project_changes
    AFTER UPDATE ON projects
    FOR EACH ROW
    EXECUTE FUNCTION track_project_manual_changes();

-- Insert initial polling configuration
INSERT INTO bc_polling_config (is_enabled, poll_interval_hours) 
VALUES (true, 2)
ON CONFLICT DO NOTHING;

-- Views for easy querying
CREATE OR REPLACE VIEW bc_recent_changes AS
SELECT 
    c.*,
    p.name as project_name,
    p.client,
    p.status as current_status
FROM bc_project_changes c
LEFT JOIN projects p ON c.project_id = p.project_id
WHERE c.detected_at >= NOW() - INTERVAL '7 days'
ORDER BY c.detected_at DESC;

CREATE OR REPLACE VIEW bc_sync_summary AS
SELECT 
    DATE(started_at) as sync_date,
    COUNT(*) as total_syncs,
    SUM(new_projects) as total_new_projects,
    SUM(updated_projects) as total_updated_projects,
    SUM(errors_count) as total_errors,
    AVG(sync_duration_ms) as avg_duration_ms,
    MAX(completed_at) as last_successful_sync
FROM bc_sync_log 
WHERE status = 'completed'
GROUP BY DATE(started_at)
ORDER BY sync_date DESC;

-- Function to clean up old data
CREATE OR REPLACE FUNCTION cleanup_bc_old_data()
RETURNS void AS $$
BEGIN
    -- Keep last 30 days of change records
    DELETE FROM bc_project_changes 
    WHERE detected_at < NOW() - INTERVAL '30 days';
    
    -- Keep last 90 days of sync logs
    DELETE FROM bc_sync_log 
    WHERE started_at < NOW() - INTERVAL '90 days';
    
    -- Keep last 7 days of snapshots (except latest for each bc_id)
    DELETE FROM bc_opportunity_snapshots 
    WHERE captured_at < NOW() - INTERVAL '7 days'
    AND snapshot_id NOT IN (
        SELECT DISTINCT ON (bc_id) snapshot_id 
        FROM bc_opportunity_snapshots 
        ORDER BY bc_id, captured_at DESC
    );
END;
$$ LANGUAGE plpgsql;

-- Comments for documentation
COMMENT ON TABLE bc_project_changes IS 'Tracks all changes to BuildingConnected projects including API updates and manual modifications';
COMMENT ON TABLE bc_sync_log IS 'Logs all BC API synchronization operations for monitoring and debugging';
COMMENT ON TABLE bc_opportunity_snapshots IS 'Stores BC opportunity data snapshots for change detection';
COMMENT ON TABLE bc_polling_config IS 'Configuration and status for automated BC API polling';

COMMENT ON COLUMN bc_project_changes.change_type IS 'Type of change: created, updated, status_change, due_date_change, addendum';
COMMENT ON COLUMN bc_project_changes.change_source IS 'Source of change: bc_api, manual, system';
COMMENT ON COLUMN bc_sync_log.sync_type IS 'Type of sync: scheduled, manual, startup';
COMMENT ON COLUMN bc_opportunity_snapshots.data_hash IS 'SHA256 hash of opportunity data for change detection';

-- Grant necessary permissions (adjust user as needed)
-- GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO your_app_user;
-- GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO your_app_user;
