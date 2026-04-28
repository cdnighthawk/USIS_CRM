const { Client } = require('pg');

const client = new Client({
  host: 'localhost',
  port: 5432,
  database: 'postgres',
  user: 'postgres',
  password: 'Cosette1!2'
});

async function checkDatabases() {
  try {
    await client.connect();
    const result = await client.query(`
      SELECT datname FROM pg_database 
      WHERE datname IN ('crm_leads', 'crm_estimates', 'crm_active')
      ORDER BY datname
    `);
    
    console.log('\n✅ Connected to PostgreSQL successfully!');
    console.log('\nExisting CRM databases:');
    if (result.rows.length === 0) {
      console.log('  (none found - databases need to be created)');
    } else {
      result.rows.forEach(row => console.log(`  - ${row.datname}`));
    }
    
    process.exit(0);
  } catch (err) {
    console.error('\n❌ Error:', err.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

checkDatabases();
