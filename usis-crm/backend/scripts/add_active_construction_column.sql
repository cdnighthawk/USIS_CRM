-- Add active_construction column to projects table
-- This column indicates whether a project is currently in active construction phase

BEGIN;

-- Add the active_construction column
ALTER TABLE projects 
ADD COLUMN active_construction BOOLEAN DEFAULT false;

-- Add a comment to document the column
COMMENT ON COLUMN projects.active_construction IS 'Indicates whether the project is currently in active construction phase';

-- Create an index for performance if querying by this field frequently
CREATE INDEX idx_projects_active_construction ON projects(active_construction);

-- Update existing projects based on status if needed
-- You can customize this logic based on your business rules
-- For example, if status 'in_progress' or 'construction' means active construction:
-- UPDATE projects SET active_construction = true WHERE status IN ('in_progress', 'construction');

-- For now, we'll leave all existing projects as false (not in active construction)
-- You can update specific projects manually or via additional scripts

COMMIT;

-- Verify the column was added
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns 
WHERE table_name = 'projects' 
AND column_name = 'active_construction';
