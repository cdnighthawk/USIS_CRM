const { Pool } = require('pg');
require('dotenv').config();

// Connection to source database (crmdb)
const sourceDbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT) || 5432,
  database: 'crmdb', // Your original database
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'password',
};

// Connection to destination database (CRM_leads)
const destDbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT) || 5432,
  database: process.env.LEADS_DB_NAME || 'crm_leads',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'password',
};

const sourcePool = new Pool(sourceDbConfig);
const destPool = new Pool(destDbConfig);

async function migrateLeadsFromCRMDB() {
  let sourceClient, destClient;
  
  try {
    console.log('🔄 Starting migration from CRMDB to crm_leads...');
    
    // Connect to both databases
    sourceClient = await sourcePool.connect();
    destClient = await destPool.connect();
    
    console.log('✅ Connected to both databases');
    
    // First, let's check what submission states exist in the source database
    console.log('🔍 Checking submission states in source database...');
    const statesQuery = `
      SELECT DISTINCT submission_state, COUNT(*) as count 
      FROM projects 
      WHERE submission_state IS NOT NULL
      GROUP BY submission_state 
      ORDER BY submission_state
    `;
    
    const statesResult = await sourceClient.query(statesQuery);
    console.log('📊 Available submission states:');
    statesResult.rows.forEach(row => {
      console.log(`  - ${row.submission_state}: ${row.count} projects`);
    });
    
    // Query to get projects with undecided and declined submission states
    const selectQuery = `
      SELECT 
        project_id, name, number, due_date, location, client, status, 
        submission_state, is_archived, created_at, updated_at,
        priority, market_sector, win_probability, rom, trade_name,
        architect, engineer, property_owner, expected_start_at, expected_finish_at,
        due_at, invited_at, project_information, location_city, location_state,
        owning_office_id, active_construction
      FROM projects 
      WHERE UPPER(submission_state) IN ('UNDECIDED', 'DECLINED', 'NO') 
        AND is_archived = false
      ORDER BY created_at DESC
    `;
    
    console.log('📋 Fetching projects to migrate...');
    const sourceResult = await sourceClient.query(selectQuery);
    
    if (sourceResult.rows.length === 0) {
      console.log('⚠️  No projects found with undecided or declined submission states');
      return;
    }
    
    console.log(`📦 Found ${sourceResult.rows.length} projects to migrate`);
    
    // Insert projects into the leads database
    let migratedCount = 0;
    let skippedCount = 0;
    
    for (const project of sourceResult.rows) {
      try {
        // Check if project already exists in destination
        const existsQuery = 'SELECT project_id FROM projects WHERE project_id = $1';
        const existsResult = await destClient.query(existsQuery, [project.project_id]);
        
        if (existsResult.rows.length > 0) {
          console.log(`⏭️  Skipping project ${project.project_id} (already exists)`);
          skippedCount++;
          continue;
        }
        
        // Insert the project
        const insertQuery = `
          INSERT INTO projects (
            project_id, name, project_number, due_date, location, client, status, 
            submission_state, is_archived, created_at, updated_at,
            priority, market_sector, win_probability, rom, trade_name,
            architect, engineer, property_owner, expected_start_at, expected_finish_at,
            due_at, invited_at, project_information, location_city, location_state,
            owning_office_id
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
            $17, $18, $19, $20, $21, $22, $23, $24, $25, $26
          )
        `;
        
        const values = [
          project.project_id, project.name, project.number, project.due_date, 
          project.location, project.client, project.status, project.submission_state,
          project.is_archived, project.created_at, project.updated_at, project.priority,
          project.market_sector, project.win_probability, project.rom, project.trade_name,
          project.architect, project.engineer, project.property_owner, 
          project.expected_start_at, project.expected_finish_at, project.due_at,
          project.invited_at, project.project_information, project.location_city,
          project.location_state, project.owning_office_id
        ];
        
        await destClient.query(insertQuery, values);
        migratedCount++;
        
        console.log(`✅ Migrated project: ${project.name} (${project.submission_state})`);
        
      } catch (error) {
        console.error(`❌ Error migrating project ${project.project_id}:`, error.message);
      }
    }
    
    console.log('\n🎉 Migration completed!');
    console.log(`📊 Summary:`);
    console.log(`  - Total projects found: ${sourceResult.rows.length}`);
    console.log(`  - Successfully migrated: ${migratedCount}`);
    console.log(`  - Skipped (already exists): ${skippedCount}`);
    console.log(`  - Errors: ${sourceResult.rows.length - migratedCount - skippedCount}`);
    
    // Verify the migration
    const verifyQuery = `
      SELECT submission_state, COUNT(*) as count 
      FROM projects 
      WHERE UPPER(submission_state) IN ('UNDECIDED', 'DECLINED', 'NO')
      GROUP BY submission_state 
      ORDER BY submission_state
    `;
    
    const verifyResult = await destClient.query(verifyQuery);
    console.log('\n📋 Projects now in crm_leads database:');
    verifyResult.rows.forEach(row => {
      console.log(`  - ${row.submission_state}: ${row.count} projects`);
    });
    
  } catch (error) {
    console.error('❌ Migration failed:', error);
    console.error('Error details:', error.message);
  } finally {
    // Clean up connections
    if (sourceClient) sourceClient.release();
    if (destClient) destClient.release();
    await sourcePool.end();
    await destPool.end();
  }
}

// Run the migration
if (require.main === module) {
  migrateLeadsFromCRMDB()
    .then(() => {
      console.log('🏁 Migration script completed');
      process.exit(0);
    })
    .catch((error) => {
      console.error('💥 Migration script failed:', error);
      process.exit(1);
    });
}

module.exports = { migrateLeadsFromCRMDB };
