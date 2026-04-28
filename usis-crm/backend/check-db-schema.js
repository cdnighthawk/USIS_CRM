import pkg from 'pg';

const { Client } = pkg;

async function checkDatabases() {
  const client = new Client({
    user: 'postgres',
    password: 'Cosette1!2',
    host: 'localhost',
    port: 5432,
    database: 'postgres' // Connect to default database first
  });

  try {
    await client.connect();
    console.log('\n=== DATABASES ===');
    
    const dbResult = await client.query("SELECT datname FROM pg_database WHERE datname LIKE 'crm%' ORDER BY datname");
    console.log('Existing CRM databases:');
    dbResult.rows.forEach(row => console.log(`  - ${row.datname}`));

    // Check tables in each database
    for (const dbName of ['crm_leads', 'crm_estimates', 'crm_active']) {
      const dbClient = new Client({
        user: 'postgres',
        password: 'Cosette1!2',
        host: 'localhost',
        port: 5432,
        database: dbName
      });

      try {
        await dbClient.connect();
        console.log(`\n=== TABLES IN ${dbName.toUpperCase()} ===`);
        
        const tableResult = await dbClient.query(`
          SELECT table_name 
          FROM information_schema.tables 
          WHERE table_schema = 'public' 
          ORDER BY table_name
        `);
        
        if (tableResult.rows.length === 0) {
          console.log(`  (no tables found)`);
        } else {
          tableResult.rows.forEach(row => console.log(`  - ${row.table_name}`));
        }
      } catch (err) {
        console.error(`  Error: ${err.message}`);
      } finally {
        await dbClient.end();
      }
    }

  } catch (error) {
    console.error('Error:', error.message);
  } finally {
    await client.end();
  }
}

checkDatabases();
