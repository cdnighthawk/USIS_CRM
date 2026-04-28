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

async function transferLeads() {
  console.log('🔄 Starting transfer of ALL LEADS from crmdb to crm_leads...');
  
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
      console.log(`  - ${row.submission_state || 'NULL'}: ${row.count} projects`);
    });

    // Transfer ALL lead projects (DECLINED, NO, UNDECIDED)
    console.log('📋 Transferring ALL lead projects...');
    
    // First get the data from source
    const leadProjects = await sourceDb.query(`
      SELECT * FROM projects 
      WHERE submission_state IN ('DECLINED', 'NO', 'UNDECIDED')
    `);
    
    console.log(`📦 Found ${leadProjects.rows.length} lead projects to transfer`);
    
    // Helper function to clean JSON fields
    function cleanJsonField(value) {
      if (value === null || value === undefined) return null;
      if (typeof value === 'object') return value; // Already parsed
      if (typeof value === 'string') {
        if (value.trim() === '' || value === '{}' || value === '[]') return null;
        try {
          JSON.parse(value);
          return value; // Valid JSON string
        } catch (e) {
          console.log(`⚠️  Cleaning invalid JSON: ${value.substring(0, 50)}...`);
          return null; // Invalid JSON, set to null
        }
      }
      return value;
    }
    
    // Insert into destination database
    let transferredCount = 0;
    let errorCount = 0;
    
    for (const project of leadProjects.rows) {
      try {
        // Clean JSON fields more aggressively
        const cleanedProject = { ...project };
        const jsonFields = ['competitors', 'custom_tags', 'outcome', 'group_children', 'bid', 'members', 'decline_reasons', 'client_values'];
        
        jsonFields.forEach(field => {
          if (cleanedProject[field] !== undefined && cleanedProject[field] !== null) {
            // Convert to string and back to clean any formatting issues
            try {
              if (typeof cleanedProject[field] === 'object') {
                cleanedProject[field] = JSON.stringify(cleanedProject[field]);
              }
            } catch (e) {
              console.log(`⚠️  Setting ${field} to null for project ${project.project_id}`);
              cleanedProject[field] = null;
            }
          }
        });
        
        const columns = Object.keys(cleanedProject).join(', ');
        const placeholders = Object.keys(cleanedProject).map((_, i) => `$${i + 1}`).join(', ');
        const values = Object.values(cleanedProject);
        
        await leadsDb.query(
          `INSERT INTO projects (${columns}) VALUES (${placeholders}) ON CONFLICT (project_id) DO NOTHING`,
          values
        );
        transferredCount++;
        
        if (transferredCount % 1000 === 0) {
          console.log(`✅ Transferred ${transferredCount} projects...`);
        }
      } catch (error) {
        console.error(`❌ Error transferring project ${project.project_id}:`, error.message);
        errorCount++;
        if (errorCount > 10) {
          console.log('❌ Too many errors, stopping transfer');
          break;
        }
      }
    }
    
    console.log(`✅ Transfer completed! Transferred ${transferredCount} projects with ${errorCount} errors.`);

    // Get final counts by submission state in destination
    const finalCountsQuery = `
      SELECT submission_state, COUNT(*) as count 
      FROM projects 
      GROUP BY submission_state 
      ORDER BY submission_state
    `;
    const finalCounts = await leadsDb.query(finalCountsQuery);

    console.log('\n📋 Projects now in crm_leads database:');
    finalCounts.rows.forEach(row => {
      console.log(`  - ${row.submission_state || 'NULL'}: ${row.count} projects`);
    });

    // Get total count
    const totalCount = await leadsDb.query('SELECT COUNT(*) FROM projects');
    console.log(`\n📊 Total projects in crm_leads: ${totalCount.rows[0].count}`);

  } catch (error) {
    console.error('❌ Transfer failed:', error);
  } finally {
    await sourceDb.end();
    await leadsDb.end();
    console.log('🏁 Transfer script completed');
  }
}

transferLeads();
