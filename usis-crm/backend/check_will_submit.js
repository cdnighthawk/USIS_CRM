import pkg from 'pg';
import dotenv from 'dotenv';
const { Client } = pkg;
dotenv.config();

const client = new Client({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'crmdb',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'password'
});

async function checkWillSubmit() {
  try {
    await client.connect();
    
    console.log('📋 Checking for WILL_SUBMIT projects...');
    const result = await client.query("SELECT project_id, name, submission_state FROM projects WHERE UPPER(submission_state) = 'WILL_SUBMIT' LIMIT 5");
    console.log('Found:', result.rows.length, 'projects with WILL_SUBMIT');
    result.rows.forEach(row => console.log('  ', row));
    
    console.log('\n📋 All distinct submission_state values:');
    const distinctResult = await client.query("SELECT DISTINCT submission_state, COUNT(*) as count FROM projects GROUP BY submission_state ORDER BY count DESC");
    distinctResult.rows.forEach(row => console.log('  ', row.submission_state || 'NULL', ':', row.count));
    
    await client.end();
  } catch (error) {
    console.error('❌ Error:', error.message);
    await client.end();
  }
}

checkWillSubmit();
