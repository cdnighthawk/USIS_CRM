import { query } from '../config/database.js';

const createTablesSQL = `
-- SUBMITTALS TABLE
CREATE TABLE IF NOT EXISTS submittals (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  submittal_number VARCHAR NOT NULL UNIQUE,
  description TEXT,
  spec_section VARCHAR,
  status VARCHAR DEFAULT 'pending',
  due_date DATE,
  submitted_date DATE,
  approved_date DATE,
  approved_by VARCHAR,
  notes TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_submittals_project_id ON submittals(project_id);
CREATE INDEX IF NOT EXISTS idx_submittals_status ON submittals(status);

-- RFIS TABLE (Request for Information)
CREATE TABLE IF NOT EXISTS rfis (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  rfi_number VARCHAR NOT NULL UNIQUE,
  question TEXT NOT NULL,
  answer TEXT,
  assigned_to VARCHAR,
  status VARCHAR DEFAULT 'open',
  response_due_date DATE,
  response_date DATE,
  created_by VARCHAR,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rfis_project_id ON rfis(project_id);
CREATE INDEX IF NOT EXISTS idx_rfis_status ON rfis(status);

-- INVOICES TABLE
CREATE TABLE IF NOT EXISTS invoices (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  invoice_number VARCHAR NOT NULL UNIQUE,
  amount NUMERIC(12, 2) NOT NULL,
  invoice_date DATE NOT NULL,
  due_date DATE,
  paid_date DATE,
  status VARCHAR DEFAULT 'draft',
  description TEXT,
  notes TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoices_project_id ON invoices(project_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_invoice_date ON invoices(invoice_date);

-- SAFETY DATA TABLE
CREATE TABLE IF NOT EXISTS safety_data (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  incident_date DATE NOT NULL,
  type VARCHAR NOT NULL,
  description TEXT NOT NULL,
  severity VARCHAR,
  reported_by VARCHAR,
  remediation TEXT,
  remediation_date DATE,
  inspector_name VARCHAR,
  status VARCHAR DEFAULT 'reported',
  notes TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_safety_data_project_id ON safety_data(project_id);
CREATE INDEX IF NOT EXISTS idx_safety_data_status ON safety_data(status);
CREATE INDEX IF NOT EXISTS idx_safety_data_incident_date ON safety_data(incident_date);

-- DAILY LOGS TABLE
CREATE TABLE IF NOT EXISTS daily_logs (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  weather VARCHAR,
  crew_size INTEGER,
  work_description TEXT,
  equipment_used TEXT,
  materials_received TEXT,
  delays_notes TEXT,
  logged_by VARCHAR,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_daily_logs_project_id ON daily_logs(project_id);
CREATE INDEX IF NOT EXISTS idx_daily_logs_log_date ON daily_logs(log_date);

-- PHOTOS TABLE
CREATE TABLE IF NOT EXISTS photos (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  photo_date DATE NOT NULL,
  description TEXT,
  category VARCHAR,
  file_path VARCHAR NOT NULL,
  file_size INTEGER,
  uploaded_by VARCHAR,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_photos_project_id ON photos(project_id);
CREATE INDEX IF NOT EXISTS idx_photos_photo_date ON photos(photo_date);

-- INSPECTIONS TABLE
CREATE TABLE IF NOT EXISTS inspections (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  inspection_date DATE NOT NULL,
  inspector_name VARCHAR NOT NULL,
  type VARCHAR NOT NULL,
  status VARCHAR DEFAULT 'completed',
  passed BOOLEAN,
  notes TEXT,
  remediation_required TEXT,
  remediation_due_date DATE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inspections_project_id ON inspections(project_id);
CREATE INDEX IF NOT EXISTS idx_inspections_status ON inspections(status);
`;

async function runMigration() {
  try {
    console.log('🔄 Running database migration...');
    
    // Execute each CREATE TABLE statement separately
    await query(`
      CREATE TABLE IF NOT EXISTS submittals (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
        submittal_number VARCHAR NOT NULL UNIQUE,
        description TEXT,
        spec_section VARCHAR,
        status VARCHAR DEFAULT 'pending',
        due_date DATE,
        submitted_date DATE,
        approved_date DATE,
        approved_by VARCHAR,
        notes TEXT,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
    console.log('  ✓ Created submittals table');
    
    await query(`CREATE INDEX IF NOT EXISTS idx_submittals_project_id ON submittals(project_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_submittals_status ON submittals(status)`);
    
    await query(`
      CREATE TABLE IF NOT EXISTS rfis (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
        rfi_number VARCHAR NOT NULL UNIQUE,
        question TEXT NOT NULL,
        answer TEXT,
        assigned_to VARCHAR,
        status VARCHAR DEFAULT 'open',
        response_due_date DATE,
        response_date DATE,
        created_by VARCHAR,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
    console.log('  ✓ Created rfis table');
    
    await query(`CREATE INDEX IF NOT EXISTS idx_rfis_project_id ON rfis(project_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_rfis_status ON rfis(status)`);
    
    await query(`
      CREATE TABLE IF NOT EXISTS invoices (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
        invoice_number VARCHAR NOT NULL UNIQUE,
        amount NUMERIC(12, 2) NOT NULL,
        invoice_date DATE NOT NULL,
        due_date DATE,
        paid_date DATE,
        status VARCHAR DEFAULT 'draft',
        description TEXT,
        notes TEXT,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
    console.log('  ✓ Created invoices table');
    
    await query(`CREATE INDEX IF NOT EXISTS idx_invoices_project_id ON invoices(project_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_invoices_invoice_date ON invoices(invoice_date)`);
    
    await query(`
      CREATE TABLE IF NOT EXISTS safety_data (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
        incident_date DATE NOT NULL,
        type VARCHAR NOT NULL,
        description TEXT NOT NULL,
        severity VARCHAR,
        reported_by VARCHAR,
        remediation TEXT,
        remediation_date DATE,
        inspector_name VARCHAR,
        status VARCHAR DEFAULT 'reported',
        notes TEXT,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
    console.log('  ✓ Created safety_data table');
    
    await query(`CREATE INDEX IF NOT EXISTS idx_safety_data_project_id ON safety_data(project_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_safety_data_status ON safety_data(status)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_safety_data_incident_date ON safety_data(incident_date)`);
    
    await query(`
      CREATE TABLE IF NOT EXISTS daily_logs (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
        log_date DATE NOT NULL,
        weather VARCHAR,
        crew_size INTEGER,
        work_description TEXT,
        equipment_used TEXT,
        materials_received TEXT,
        delays_notes TEXT,
        logged_by VARCHAR,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
    console.log('  ✓ Created daily_logs table');
    
    await query(`CREATE INDEX IF NOT EXISTS idx_daily_logs_project_id ON daily_logs(project_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_daily_logs_log_date ON daily_logs(log_date)`);
    
    await query(`
      CREATE TABLE IF NOT EXISTS photos (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
        photo_date DATE NOT NULL,
        description TEXT,
        category VARCHAR,
        file_path VARCHAR NOT NULL,
        file_size INTEGER,
        uploaded_by VARCHAR,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    console.log('  ✓ Created photos table');
    
    await query(`CREATE INDEX IF NOT EXISTS idx_photos_project_id ON photos(project_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_photos_photo_date ON photos(photo_date)`);
    
    await query(`
      CREATE TABLE IF NOT EXISTS inspections (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
        inspection_date DATE NOT NULL,
        inspector_name VARCHAR NOT NULL,
        type VARCHAR NOT NULL,
        status VARCHAR DEFAULT 'completed',
        passed BOOLEAN,
        notes TEXT,
        remediation_required TEXT,
        remediation_due_date DATE,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
    console.log('  ✓ Created inspections table');
    
    await query(`CREATE INDEX IF NOT EXISTS idx_inspections_project_id ON inspections(project_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_inspections_status ON inspections(status)`);
    
    console.log('\n✅ Migration completed successfully!');
    console.log('\n📊 Tables created:');
    console.log('  ✓ submittals');
    console.log('  ✓ rfis');
    console.log('  ✓ invoices');
    console.log('  ✓ safety_data');
    console.log('  ✓ daily_logs');
    console.log('  ✓ photos');
    console.log('  ✓ inspections');
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    process.exit(1);
  }
}

runMigration();
