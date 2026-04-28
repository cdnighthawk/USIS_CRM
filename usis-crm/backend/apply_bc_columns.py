import os, sys
sys.path.insert(0, 'D:/CRM-New/usis-crm/backend')
from dotenv import load_dotenv
load_dotenv('D:/CRM-New/usis-crm/backend/.env')
import psycopg2

db_url = os.getenv('DATABASE_URL') or f"postgresql://{os.getenv('DB_USER')}:{os.getenv('DB_PASSWORD')}@{os.getenv('DB_HOST','localhost')}:{os.getenv('DB_PORT',5432)}/{os.getenv('DB_NAME','CRM')}"
conn = psycopg2.connect(db_url)
cur = conn.cursor()

cur.execute("""
ALTER TABLE projects
ADD COLUMN IF NOT EXISTS win_probability INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS outcome_state VARCHAR(50),
ADD COLUMN IF NOT EXISTS bc_architect TEXT,
ADD COLUMN IF NOT EXISTS bc_engineer TEXT,
ADD COLUMN IF NOT EXISTS average_crew_size INTEGER,
ADD COLUMN IF NOT EXISTS client_values JSONB,
ADD COLUMN IF NOT EXISTS competitors JSONB DEFAULT '[]',
ADD COLUMN IF NOT EXISTS contract_duration INTEGER,
ADD COLUMN IF NOT EXISTS contract_start_at TIMESTAMP,
ADD COLUMN IF NOT EXISTS custom_tags JSONB DEFAULT '[]',
ADD COLUMN IF NOT EXISTS decline_reasons JSONB DEFAULT '[]',
ADD COLUMN IF NOT EXISTS default_currency VARCHAR(10),
ADD COLUMN IF NOT EXISTS estimating_hours NUMERIC(8,2),
ADD COLUMN IF NOT EXISTS fee_percentage NUMERIC(5,2),
ADD COLUMN IF NOT EXISTS follow_up_at TIMESTAMP,
ADD COLUMN IF NOT EXISTS group_children JSONB DEFAULT '[]',
ADD COLUMN IF NOT EXISTS is_nda_required BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS is_parent BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS bc_members JSONB DEFAULT '[]',
ADD COLUMN IF NOT EXISTS bc_outcome JSONB,
ADD COLUMN IF NOT EXISTS owning_office_id VARCHAR(255),
ADD COLUMN IF NOT EXISTS parent_bc_id VARCHAR(255),
ADD COLUMN IF NOT EXISTS profit_margin NUMERIC(5,2),
ADD COLUMN IF NOT EXISTS project_is_public BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS property_owner TEXT,
ADD COLUMN IF NOT EXISTS property_tenant TEXT,
ADD COLUMN IF NOT EXISTS request_type VARCHAR(100),
ADD COLUMN IF NOT EXISTS rom NUMERIC(15,2),
ADD COLUMN IF NOT EXISTS trade_specific_instructions TEXT
""")
conn.commit()
print("✅ Columns added to projects table")

cur.execute("""
SELECT column_name FROM information_schema.columns
WHERE table_name='projects'
AND column_name IN ('win_probability','competitors','bc_members','bc_outcome','decline_reasons','custom_tags','contract_start_at','profit_margin')
ORDER BY column_name
""")
print("Verified columns:", [r[0] for r in cur.fetchall()])
conn.close()
