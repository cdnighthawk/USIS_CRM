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

async function testQuery() {
  try {
    await client.connect();
    
    console.log('🔍 Testing submission_state filtering...');
    
    // Test query with YES filter
    let result = await client.query("SELECT project_id, name, submission_state FROM projects WHERE UPPER(submission_state) = 'YES' LIMIT 5");
    console.log('📋 Projects with YES submission_state:', result.rows.length);
    result.rows.forEach(row => console.log('  ', row));
    
    // Test query with UNDECIDED filter
    result = await client.query("SELECT project_id, name, submission_state FROM projects WHERE (UPPER(submission_state) = 'UNDECIDED' OR submission_state IS NULL) LIMIT 5");
    console.log('\n📋 Projects with UNDECIDED/NULL submission_state:', result.rows.length);
    result.rows.forEach(row => console.log('  ', row));
    
    // Test query with NO filter
    result = await client.query("SELECT project_id, name, submission_state FROM projects WHERE UPPER(submission_state) = 'NO' LIMIT 5");
    console.log('\n📋 Projects with NO submission_state:', result.rows.length);
    result.rows.forEach(row => console.log('  ', row));
    
    // Test query with MAYBE filter
    result = await client.query("SELECT project_id, name, submission_state FROM projects WHERE UPPER(submission_state) = 'MAYBE' LIMIT 5");
    console.log('\n📋 Projects with MAYBE submission_state:', result.rows.length);
    result.rows.forEach(row => console.log('  ', row));
    
    await client.end();
  } catch (error) {
    console.error('❌ Error:', error.message);
    await client.end();
  }
}

testQuery();
