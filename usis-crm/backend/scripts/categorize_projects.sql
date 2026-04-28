-- Categorize 74 projects into three stages
-- Leads: 24 projects (IDs 1-24)
-- Estimates: 25 projects (IDs 25-49)
-- Active Projects: 25 projects (IDs 50-74)

-- Update first 24 projects to 'leads' stage
UPDATE projects SET project_stage = 'leads' WHERE id <= 24;

-- Update next 25 projects to 'estimates' stage
UPDATE projects SET project_stage = 'estimates' WHERE id > 24 AND id <= 49;

-- Update last 25 projects to 'active' stage
UPDATE projects SET project_stage = 'active' WHERE id > 49;

-- Verify the categorization
SELECT project_stage, COUNT(*) as count FROM projects GROUP BY project_stage;
