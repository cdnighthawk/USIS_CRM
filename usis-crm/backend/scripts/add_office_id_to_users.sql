-- Add office_id column to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS office_id VARCHAR(255);

-- Create index for performance
CREATE INDEX IF NOT EXISTS idx_users_office_id ON users(office_id);

-- Update comment
COMMENT ON COLUMN users.office_id IS 'Reference to company_offices.id for user office assignment';