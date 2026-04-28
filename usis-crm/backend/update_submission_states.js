import pkg from 'pg';
import dotenv from 'dotenv';
const { Client } = pkg;

// Load environment variables
dotenv.config();

const client = new Client({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'crmdb',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'password'
});

async function updateSubmissionStates() {
  try {
    await client.connect();
    
    console.log('📊 Current submission_state values:');
    let result = await client.query('SELECT DISTINCT submission_state, COUNT(*) as count FROM projects GROUP BY submission_state ORDER BY count DESC LIMIT 10');
    result.rows.forEach(row => {
      console.log(`  ${row.submission_state || 'NULL'}: ${row.count} projects`);
    });

    console.log('\n🔄 Updating some projects for testing...');
    await client.query("UPDATE projects SET submission_state = 'YES' WHERE project_id IN (SELECT project_id FROM projects LIMIT 5)");
    await client.query("UPDATE projects SET submission_state = 'NO' WHERE project_id IN (SELECT project_id FROM projects OFFSET 5 LIMIT 3)");
    await client.query("UPDATE projects SET submission_state = 'MAYBE' WHERE project_id IN (SELECT project_id FROM projects OFFSET 8 LIMIT 2)");
    
    console.log('\n📊 Updated submission_state values:');
    result = await client.query('SELECT DISTINCT submission_state, COUNT(*) as count FROM projects GROUP BY submission_state ORDER BY count DESC');
    result.rows.forEach(row => {
      console.log(`  ${row.submission_state || 'NULL'}: ${row.count} projects`);
    });
    
    await client.end();
    console.log('\n✅ Database update complete');
  } catch (error) {
    console.error('❌ Error:', error.message);
    await client.end();
  }
}

updateSubmissionStates();
