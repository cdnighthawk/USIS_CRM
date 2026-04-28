-- Database schema for BuildingConnected filter settings
-- Run this in your PostgreSQL database (CRMDB)

CREATE TABLE IF NOT EXISTS bc_filter_settings (
    id SERIAL PRIMARY KEY,
    setting_type VARCHAR(50) NOT NULL, -- 'auto_accept_gcs', 'auto_decline_gcs', 'no_work_states'
    value VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_bc_filter_settings_type ON bc_filter_settings(setting_type);

-- Insert initial settings
INSERT INTO bc_filter_settings (setting_type, value) VALUES
    ('auto_accept_gcs', 'GC1'), 
    ('auto_accept_gcs', 'GC2'), 
    ('auto_accept_gcs', 'GC3'),
    ('auto_accept_gcs', 'GC4'), 
    ('auto_accept_gcs', 'GC5'),
    ('auto_decline_gcs', 'GC6'), 
    ('auto_decline_gcs', 'GC7'), 
    ('auto_decline_gcs', 'GC8'),
    ('auto_decline_gcs', 'GC9'),
    ('no_work_states', 'CA'), 
    ('no_work_states', 'NY'), 
    ('no_work_states', 'TX')
ON CONFLICT DO NOTHING;

-- Function to update the updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Trigger to automatically update updated_at
CREATE TRIGGER update_bc_filter_settings_updated_at 
    BEFORE UPDATE ON bc_filter_settings 
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
