const { Pool } = require('pg');

// Source database connection (crmdb)
const sourceDb = new Pool({
  user: 'postgres',
  host: 'localhost',
  database: 'crmdb',
  password: 'Cosette1!2',
  port: 5432
});

// Destination database connection (crm_leads)
const leadsDb = new Pool({
  user: 'postgres',
  host: 'localhost',
  database: 'crm_leads',
  password: 'Cosette1!2',
  port: 5432
});

async function migrateLeads() {
  console.log('🔄 Starting simplified migration of LEADS from crmdb to crm_leads...');
  
  try {
    // Test connections
    await sourceDb.query('SELECT 1');
    await leadsDb.query('SELECT 1');
    console.log('✅ Connected to both databases');

    // Check submission states in source database
    console.log('🔍 Checking submission states in source database...');
    const statesResult = await sourceDb.query(`
      SELECT submission_state, COUNT(*) as count 
      FROM projects 
      GROUP BY submission_state 
      ORDER BY submission_state
    `);
    
    console.log('📊 Available submission states:');
    statesResult.rows.forEach(row => {
      console.log(`  - ${row.submission_state}: ${row.count} projects`);
    });

    // Fetch ALL projects that should be leads (DECLINED, NO, UNDECIDED)
    console.log('📋 Fetching ALL lead projects to migrate...');
    const leadProjectsQuery = `
      SELECT 
        project_id, name, client, status, submission_state, outcome_state,
        priority, due_date, due_at, rom, win_probability, location,
        location_city, location_state, trade_name, market_sector,
        architect, engineer, property_owner, project_information,
        created_at, updated_at, invited_at, expected_start_at, expected_finish_at,
        contract_start_at, contract_duration, average_crew_size, estimating_hours,
        fee_percentage, profit_margin, final_value, follow_up_at, job_walk_at,
        rfis_due_at, project_size, is_nda_required, project_is_public,
        is_sealed_bidding, request_type, source, default_currency, is_archived
      FROM projects 
      WHERE submission_state IN ('DECLINED', 'NO', 'UNDECIDED')
      ORDER BY project_id
    `;
    
    const leadProjects = await sourceDb.query(leadProjectsQuery);
    console.log(`📦 Found ${leadProjects.rows.length} lead projects to migrate`);

    // Check which projects already exist in the destination
    const existingProjectsQuery = `SELECT project_id FROM projects`;
    const existingProjects = await leadsDb.query(existingProjectsQuery);
    const existingIds = new Set(existingProjects.rows.map(row => row.project_id));

    let migratedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    // Migrate each lead project with only matching fields
    for (const project of leadProjects.rows) {
      try {
        // Skip if already exists
        if (existingIds.has(project.project_id)) {
          skippedCount++;
          if (skippedCount % 1000 === 0) {
            console.log(`⏭️  Skipped ${skippedCount} existing projects...`);
          }
          continue;
        }

        // Insert into leads database with only compatible fields
        const insertQuery = `
          INSERT INTO projects (
            project_id, name, client, status, submission_state, outcome_state,
            priority, due_date, due_at, rom, win_probability, location,
            location_city, location_state, trade_name, market_sector,
            architect, engineer, property_owner, project_information,
            created_at, updated_at, invited_at, expected_start_at, expected_finish_at,
            contract_start_at, contract_duration, average_crew_size, estimating_hours,
            fee_percentage, profit_margin, final_value, follow_up_at, job_walk_at,
            rfis_due_at, project_size, is_nda_required, project_is_public,
            is_sealed_bidding, request_type, source, default_currency, is_archived
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34, $35, $36, $37, $38, $39, $40, $41, $42, $43)
        `;

        const values = [
          project.project_id,
          project.name,
          project.client,
          project.status?.toString() || 'undecided',
          project.submission_state,
          project.outcome_state,
          project.priority,
          project.due_date,
          project.due_at,
          project.rom,
          project.win_probability,
          project.location,
          project.location_city,
          project.location_state,
          project.trade_name,
          project.market_sector,
          project.architect,
          project.engineer,
          project.property_owner,
          project.project_information,
          project.created_at || new Date(),
          project.updated_at || new Date(),
          project.invited_at,
          project.expected_start_at,
          project.expected_finish_at,
          project.contract_start_at,
          project.contract_duration,
          project.average_crew_size,
          project.estimating_hours,
          project.fee_percentage,
          project.profit_margin,
          project.final_value,
          project.follow_up_at,
          project.job_walk_at,
          project.rfis_due_at,
          project.project_size,
          project.is_nda_required,
          project.project_is_public,
          project.is_sealed_bidding,
          project.request_type,
          project.source,
          project.default_currency,
          project.is_archived
        ];

        await leadsDb.query(insertQuery, values);
        migratedCount++;
        
        if (migratedCount % 1000 === 0) {
          console.log(`✅ Migrated ${migratedCount} projects...`);
        }

      } catch (error) {
        console.error(`❌ Error migrating project ${project.project_id}:`, error.message);
        errorCount++;
        
        if (errorCount > 10) {
          console.log('❌ Too many errors, stopping migration');
          break;
        }
      }
    }

    // Get final counts by submission state
    const finalCountsQuery = `
      SELECT submission_state, COUNT(*) as count 
      FROM projects 
      GROUP BY submission_state 
      ORDER BY submission_state
    `;
    const finalCounts = await leadsDb.query(finalCountsQuery);

    console.log('\n🎉 Migration completed!');
    console.log('📊 Summary:');
    console.log(`  - Total projects found: ${leadProjects.rows.length}`);
    console.log(`  - Successfully migrated: ${migratedCount}`);
    console.log(`  - Skipped (already exists): ${skippedCount}`);
    console.log(`  - Errors: ${errorCount}`);

    console.log('\n📋 Projects now in crm_leads database:');
    finalCounts.rows.forEach(row => {
      console.log(`  - ${row.submission_state || 'NULL'}: ${row.count} projects`);
    });

  } catch (error) {
    console.error('❌ Migration failed:', error);
  } finally {
    await sourceDb.end();
    await leadsDb.end();
    console.log('🏁 Migration script completed');
  }
}

migrateLeads();
