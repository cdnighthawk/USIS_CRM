-- Add project_stage column if it doesn't exist
ALTER TABLE projects ADD COLUMN IF NOT EXISTS project_stage VARCHAR(50) DEFAULT 'leads';

-- Create index for better filtering
CREATE INDEX IF NOT EXISTS idx_projects_stage ON projects(project_stage);
