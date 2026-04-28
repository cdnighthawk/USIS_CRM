const { Client } = require('pg');
require('dotenv').config();

// PostgreSQL admin connection (to create databases)
const adminConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT) || 5432,
  database: 'postgres', // Connect to default postgres database
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'password',
};

// Database names
const databases = {
  leads: process.env.LEADS_DB_NAME || 'crm_leads',
  estimates: process.env.ESTIMATES_DB_NAME || 'crm_estimates',
  active: process.env.ACTIVE_DB_NAME || 'crm_active'
};

// Basic projects table schema (will be customized per database)
const baseProjectsSchema = `
  CREATE TABLE IF NOT EXISTS projects (
    project_id SERIAL PRIMARY KEY,
    project_number VARCHAR(50) UNIQUE,
    name VARCHAR(255) NOT NULL,
    client VARCHAR(255),
    status VARCHAR(100),
    submission_state VARCHAR(100),
    outcome_state VARCHAR(100),
    priority VARCHAR(50),
    due_date DATE,
    due_at TIMESTAMP,
    rom DECIMAL(15, 2),
    win_probability INTEGER,
    location TEXT,
    location_city VARCHAR(255),
    location_state VARCHAR(100),
    trade_name VARCHAR(255),
    market_sector VARCHAR(255),
    architect VARCHAR(255),
    engineer VARCHAR(255),
    property_owner VARCHAR(255),
    project_information TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    invited_at TIMESTAMP,
    expected_start_at TIMESTAMP,
    expected_finish_at TIMESTAMP,
    contract_start_at TIMESTAMP,
    contract_duration INTEGER,
    average_crew_size INTEGER,
    estimating_hours DECIMAL(8, 2),
    fee_percentage DECIMAL(5, 2),
    profit_margin DECIMAL(5, 2),
    final_value DECIMAL(15, 2),
    follow_up_at TIMESTAMP,
    job_walk_at TIMESTAMP,
    rfis_due_at TIMESTAMP,
    project_size DECIMAL(15, 2),
    is_nda_required BOOLEAN DEFAULT FALSE,
    project_is_public BOOLEAN DEFAULT FALSE,
    is_sealed_bidding BOOLEAN DEFAULT FALSE,
    request_type VARCHAR(100),
    source VARCHAR(255),
    default_currency VARCHAR(10) DEFAULT 'USD',
    owning_office_id INTEGER,
    is_archived BOOLEAN DEFAULT FALSE
  );
`;

// Additional tables for each database type
const leadsSpecificTables = `
  -- Leads tracking table
  CREATE TABLE IF NOT EXISTS lead_tracking (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(project_id),
    lead_source VARCHAR(255),
    qualification_score INTEGER,
    qualification_notes TEXT,
    assigned_estimator VARCHAR(255),
    initial_contact_date TIMESTAMP,
    last_contact_date TIMESTAMP,
    next_follow_up TIMESTAMP,
    lead_temperature VARCHAR(50), -- hot, warm, cold
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  -- Lead qualification criteria
  CREATE TABLE IF NOT EXISTS lead_qualification (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(project_id),
    budget_confirmed BOOLEAN DEFAULT FALSE,
    timeline_realistic BOOLEAN DEFAULT FALSE,
    decision_maker_identified BOOLEAN DEFAULT FALSE,
    competition_level VARCHAR(50),
    relationship_strength VARCHAR(50),
    technical_fit_score INTEGER,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
`;

const estimatesSpecificTables = `
  -- Estimate details table
  CREATE TABLE IF NOT EXISTS estimate_details (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(project_id),
    estimate_number VARCHAR(50) UNIQUE,
    estimator_assigned VARCHAR(255),
    estimate_status VARCHAR(100), -- draft, in_progress, review, final, submitted
    total_estimated_cost DECIMAL(15, 2),
    labor_cost DECIMAL(15, 2),
    material_cost DECIMAL(15, 2),
    equipment_cost DECIMAL(15, 2),
    overhead_percentage DECIMAL(5, 2),
    profit_percentage DECIMAL(5, 2),
    bond_percentage DECIMAL(5, 2),
    contingency_percentage DECIMAL(5, 2),
    bid_amount DECIMAL(15, 2),
    estimate_confidence INTEGER, -- 1-10 scale
    hours_spent DECIMAL(8, 2),
    submission_deadline TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  -- Estimate line items
  CREATE TABLE IF NOT EXISTS estimate_line_items (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(project_id),
    estimate_id INTEGER REFERENCES estimate_details(id),
    csi_code VARCHAR(20),
    description TEXT,
    quantity DECIMAL(12, 4),
    unit VARCHAR(50),
    unit_cost DECIMAL(12, 4),
    total_cost DECIMAL(15, 2),
    labor_hours DECIMAL(8, 2),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  -- Bid tracking
  CREATE TABLE IF NOT EXISTS bid_tracking (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(project_id),
    bid_submitted_at TIMESTAMP,
    bid_amount DECIMAL(15, 2),
    our_rank INTEGER,
    total_bidders INTEGER,
    low_bid DECIMAL(15, 2),
    high_bid DECIMAL(15, 2),
    award_decision_date DATE,
    award_result VARCHAR(50), -- won, lost, cancelled
    feedback_received TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
`;

const activeProjectsSpecificTables = `
  -- Active project details
  CREATE TABLE IF NOT EXISTS active_project_details (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(project_id),
    contract_number VARCHAR(100),
    project_manager VARCHAR(255),
    site_supervisor VARCHAR(255),
    contract_value DECIMAL(15, 2),
    change_order_value DECIMAL(15, 2),
    current_project_value DECIMAL(15, 2),
    percent_complete DECIMAL(5, 2),
    actual_start_date DATE,
    scheduled_completion DATE,
    projected_completion DATE,
    project_phase VARCHAR(100),
    weather_days_used INTEGER DEFAULT 0,
    safety_incidents INTEGER DEFAULT 0,
    quality_score INTEGER,
    client_satisfaction INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  -- Project schedule/milestones
  CREATE TABLE IF NOT EXISTS project_milestones (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(project_id),
    milestone_name VARCHAR(255),
    milestone_type VARCHAR(100), -- start, finish, delivery, inspection
    scheduled_date DATE,
    actual_date DATE,
    status VARCHAR(50), -- pending, in_progress, completed, delayed
    responsible_party VARCHAR(255),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  -- Change orders
  CREATE TABLE IF NOT EXISTS change_orders (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(project_id),
    change_order_number VARCHAR(50),
    description TEXT,
    change_type VARCHAR(100), -- addition, deletion, modification
    cost_impact DECIMAL(15, 2),
    time_impact INTEGER, -- days
    status VARCHAR(50), -- pending, approved, rejected, executed
    requested_by VARCHAR(255),
    approved_by VARCHAR(255),
    requested_date DATE,
    approved_date DATE,
    reason TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );

  -- Daily reports/logs
  CREATE TABLE IF NOT EXISTS daily_reports (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(project_id),
    report_date DATE,
    weather_conditions VARCHAR(255),
    crew_count INTEGER,
    work_performed TEXT,
    materials_delivered TEXT,
    equipment_on_site TEXT,
    safety_observations TEXT,
    issues_problems TEXT,
    reported_by VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
`;

// Function to create a single database
async function createDatabase(dbName) {
  const client = new Client(adminConfig);
  try {
    await client.connect();
    
    // Check if database exists
    const checkResult = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [dbName]
    );
    
    if (checkResult.rows.length === 0) {
      // Create database
      await client.query(`CREATE DATABASE "${dbName}"`);
      console.log(`✅ Created database: ${dbName}`);
    } else {
      console.log(`📋 Database already exists: ${dbName}`);
    }
  } catch (err) {
    console.error(`❌ Error creating database ${dbName}:`, err.message);
    throw err;
  } finally {
    await client.end();
  }
}

// Function to setup tables in a specific database
async function setupTables(dbName, additionalTables = '') {
  const client = new Client({
    ...adminConfig,
    database: dbName
  });
  
  try {
    await client.connect();
    
    // Create base projects table
    await client.query(baseProjectsSchema);
    console.log(`✅ Created base tables in ${dbName}`);
    
    // Create database-specific tables
    if (additionalTables) {
      await client.query(additionalTables);
      console.log(`✅ Created specific tables in ${dbName}`);
    }
    
    // Create indexes for better performance
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
      CREATE INDEX IF NOT EXISTS idx_projects_submission_state ON projects(submission_state);
      CREATE INDEX IF NOT EXISTS idx_projects_due_date ON projects(due_date);
      CREATE INDEX IF NOT EXISTS idx_projects_created_at ON projects(created_at);
      CREATE INDEX IF NOT EXISTS idx_projects_client ON projects(client);
    `);
    
    console.log(`✅ Created indexes in ${dbName}`);
    
  } catch (err) {
    console.error(`❌ Error setting up tables in ${dbName}:`, err.message);
    throw err;
  } finally {
    await client.end();
  }
}

// Main setup function
async function setupMultiDatabaseSystem() {
  console.log('🚀 Starting Multi-Database System Setup...');
  console.log('📊 Creating databases: leads, estimates, active projects');
  
  try {
    // Create all databases
    for (const [type, dbName] of Object.entries(databases)) {
      await createDatabase(dbName);
    }
    
    console.log('\n📋 Setting up database schemas...');
    
    // Setup tables for each database
    await setupTables(databases.leads, leadsSpecificTables);
    await setupTables(databases.estimates, estimatesSpecificTables);
    await setupTables(databases.active, activeProjectsSpecificTables);
    
    console.log('\n🎉 Multi-Database System Setup Complete!');
    console.log('\n📊 Database Summary:');
    console.log(`  🔍 Leads Database: ${databases.leads}`);
    console.log(`  📋 Estimates Database: ${databases.estimates}`);
    console.log(`  🚧 Active Projects Database: ${databases.active}`);
    
  } catch (err) {
    console.error('❌ Setup failed:', err.message);
    process.exit(1);
  }
}

// Run setup if called directly
if (require.main === module) {
  setupMultiDatabaseSystem()
    .then(() => {
      console.log('\n✅ Setup script completed successfully');
      process.exit(0);
    })
    .catch(err => {
      console.error('❌ Setup script failed:', err);
      process.exit(1);
    });
}

module.exports = {
  setupMultiDatabaseSystem,
  createDatabase,
  setupTables,
  databases
};
