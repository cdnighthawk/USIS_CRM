"""
Database initialization SQL for DIR eCPR module.
Creates tables for projects, contractors, employees, payroll items, and submissions.
"""

CREATE_DIR_TABLES_SQL = """

-- DIR Contractors (company information for eCPR)
CREATE TABLE IF NOT EXISTS dir_contractors (
    contractor_id SERIAL PRIMARY KEY,
    company_name VARCHAR(56) NOT NULL,
    fein VARCHAR(9) NOT NULL UNIQUE,
    pwcr_number VARCHAR(10) DEFAULT 'NA',
    license_type VARCHAR(10) CHECK (license_type IN ('CSLB', 'PL', 'OTHER')),
    license_num VARCHAR(56) NOT NULL,
    street VARCHAR(40) NOT NULL,
    city VARCHAR(25) NOT NULL,
    state VARCHAR(2) CHECK (state ~ '^[A-Z]{2}$'),
    zip_code VARCHAR(5) CHECK (zip_code ~ '^[0-9]{5}$'),
    insurance_num VARCHAR(40),
    email VARCHAR(60) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- DIR Projects (public works projects)
CREATE TABLE IF NOT EXISTS dir_projects (
    project_id SERIAL PRIMARY KEY,
    dlse_project_id VARCHAR(18) NOT NULL UNIQUE,
    contract_agency VARCHAR(56) NOT NULL,
    awarding_body_id VARCHAR(9),
    project_num VARCHAR(50),
    contract_id VARCHAR(25),
    internal_project_name VARCHAR(256),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- QuickBooks Payroll Item Mapping to DIR Classifications
CREATE TABLE IF NOT EXISTS qb_payroll_item_mappings (
    mapping_id SERIAL PRIMARY KEY,
    qb_item_code VARCHAR(50) NOT NULL,
    qb_item_name VARCHAR(256),
    dir_work_classification VARCHAR(300) NOT NULL,
    contractor_id INTEGER REFERENCES dir_contractors(contractor_id) ON DELETE SET NULL,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(qb_item_code, contractor_id)
);

-- DIR Employee Master Data (synced from QB, with encryption for SSN)
CREATE TABLE IF NOT EXISTS dir_employees (
    employee_id SERIAL PRIMARY KEY,
    contractor_id INTEGER NOT NULL REFERENCES dir_contractors(contractor_id) ON DELETE CASCADE,
    full_name VARCHAR(256) NOT NULL,
    ssn_encrypted TEXT NOT NULL,  -- Store encrypted SSN
    ssn_last_four VARCHAR(4),  -- For quick lookup without decryption
    address_street VARCHAR(40) NOT NULL,
    address_city VARCHAR(25) NOT NULL,
    address_state VARCHAR(2) CHECK (address_state ~ '^[A-Z]{2}$'),
    address_zip VARCHAR(5) CHECK (address_zip ~ '^[0-9]{5}$'),
    default_work_classification VARCHAR(300),
    default_withholding_exemptions INTEGER DEFAULT 0,
    qb_employee_id VARCHAR(100),  -- QB employee reference
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(contractor_id, ssn_last_four)
);

-- Payroll Submissions
CREATE TABLE IF NOT EXISTS dir_payroll_submissions (
    submission_id SERIAL PRIMARY KEY,
    contractor_id INTEGER NOT NULL REFERENCES dir_contractors(contractor_id) ON DELETE CASCADE,
    project_id INTEGER NOT NULL REFERENCES dir_projects(project_id) ON DELETE CASCADE,
    week_ending DATE NOT NULL,
    payroll_num INTEGER,  -- Auto-assigned by DIR system (read-only)
    amendment_num INTEGER DEFAULT 0,  -- Amendment sequence
    statement_of_np BOOLEAN DEFAULT FALSE,
    employee_count INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    submitted_at TIMESTAMP,
    dir_confirmation_num VARCHAR(100),  -- Receipt number from DIR
    submission_status VARCHAR(50) DEFAULT 'DRAFT',  -- DRAFT, SUBMITTED, ACCEPTED, REJECTED
    rejection_reason TEXT,
    notes TEXT,
    UNIQUE(contractor_id, project_id, week_ending, amendment_num)
);

-- Payroll Records (per employee per week)
CREATE TABLE IF NOT EXISTS dir_payroll_records (
    record_id SERIAL PRIMARY KEY,
    submission_id INTEGER NOT NULL REFERENCES dir_payroll_submissions(submission_id) ON DELETE CASCADE,
    employee_id INTEGER NOT NULL REFERENCES dir_employees(employee_id) ON DELETE RESTRICT,
    work_classification VARCHAR(300) NOT NULL,
    withholding_exemptions INTEGER DEFAULT 0,
    
    -- Hours (7 days, decimal format)
    day1_straight DECIMAL(5,2) DEFAULT 0,
    day1_overtime DECIMAL(5,2) DEFAULT 0,
    day1_doubletime DECIMAL(5,2) DEFAULT 0,
    day1_date DATE,
    
    day2_straight DECIMAL(5,2) DEFAULT 0,
    day2_overtime DECIMAL(5,2) DEFAULT 0,
    day2_doubletime DECIMAL(5,2) DEFAULT 0,
    day2_date DATE,
    
    day3_straight DECIMAL(5,2) DEFAULT 0,
    day3_overtime DECIMAL(5,2) DEFAULT 0,
    day3_doubletime DECIMAL(5,2) DEFAULT 0,
    day3_date DATE,
    
    day4_straight DECIMAL(5,2) DEFAULT 0,
    day4_overtime DECIMAL(5,2) DEFAULT 0,
    day4_doubletime DECIMAL(5,2) DEFAULT 0,
    day4_date DATE,
    
    day5_straight DECIMAL(5,2) DEFAULT 0,
    day5_overtime DECIMAL(5,2) DEFAULT 0,
    day5_doubletime DECIMAL(5,2) DEFAULT 0,
    day5_date DATE,
    
    day6_straight DECIMAL(5,2) DEFAULT 0,
    day6_overtime DECIMAL(5,2) DEFAULT 0,
    day6_doubletime DECIMAL(5,2) DEFAULT 0,
    day6_date DATE,
    
    day7_straight DECIMAL(5,2) DEFAULT 0,
    day7_overtime DECIMAL(5,2) DEFAULT 0,
    day7_doubletime DECIMAL(5,2) DEFAULT 0,
    day7_date DATE,
    
    -- Totals
    total_straight_hours DECIMAL(7,2) DEFAULT 0,
    total_overtime_hours DECIMAL(7,2) DEFAULT 0,
    total_doubletime_hours DECIMAL(7,2) DEFAULT 0,
    
    -- Pay rates
    hourly_rate_straight DECIMAL(8,2) NOT NULL,
    hourly_rate_overtime DECIMAL(8,2) NOT NULL,
    hourly_rate_doubletime DECIMAL(8,2) NOT NULL,
    
    -- Gross pay
    gross_this_project DECIMAL(12,2) NOT NULL,
    gross_all_work DECIMAL(12,2) NOT NULL,
    
    -- Deductions & contributions
    fed_tax DECIMAL(12,2) DEFAULT 0,
    fica DECIMAL(12,2) DEFAULT 0,
    state_tax DECIMAL(12,2) DEFAULT 0,
    sdi DECIMAL(12,2) DEFAULT 0,
    sui DECIMAL(12,2) DEFAULT 0,
    other_deductions DECIMAL(12,2) DEFAULT 0,
    fringe_contributions DECIMAL(12,2) DEFAULT 0,
    
    -- Net pay
    net_wage_paid_week DECIMAL(12,2) NOT NULL,
    check_num VARCHAR(20) NOT NULL,
    
    -- Optional notes
    notes TEXT,
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Submission Audit Log
CREATE TABLE IF NOT EXISTS dir_submission_audit_log (
    log_id SERIAL PRIMARY KEY,
    submission_id INTEGER NOT NULL REFERENCES dir_payroll_submissions(submission_id) ON DELETE CASCADE,
    action VARCHAR(50),  -- CREATED, UPDATED, VALIDATED, SUBMITTED, AMENDMENT_CREATED
    actor VARCHAR(256),  -- User who performed action
    changes_json TEXT,  -- JSON of what changed
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_dir_employees_contractor ON dir_employees(contractor_id);
CREATE INDEX IF NOT EXISTS idx_dir_employees_ssn_last_four ON dir_employees(ssn_last_four);
CREATE INDEX IF NOT EXISTS idx_dir_payroll_submissions_contractor_project ON dir_payroll_submissions(contractor_id, project_id);
CREATE INDEX IF NOT EXISTS idx_dir_payroll_submissions_week_ending ON dir_payroll_submissions(week_ending);
CREATE INDEX IF NOT EXISTS idx_dir_payroll_records_submission ON dir_payroll_records(submission_id);
CREATE INDEX IF NOT EXISTS idx_dir_payroll_records_employee ON dir_payroll_records(employee_id);
CREATE INDEX IF NOT EXISTS idx_qb_payroll_mappings_contractor ON qb_payroll_item_mappings(contractor_id);
"""

def init_dir_schema(db_conn):
    """Initialize DIR eCPR database schema."""
    cursor = db_conn.cursor()
    try:
        cursor.execute(CREATE_DIR_TABLES_SQL)
        db_conn.commit()
        print("✓ DIR eCPR schema initialized successfully")
    except Exception as e:
        db_conn.rollback()
        print(f"✗ Failed to initialize DIR eCPR schema: {e}")
        raise
    finally:
        cursor.close()
