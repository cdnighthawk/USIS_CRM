const { Client } = require('pg');

const checkDatabaseContent = async () => {
  const databases = ['crm_leads', 'crm_estimates', 'crm_active'];
  
  for (const dbName of databases) {
    console.log(`\n=== DATABASE: ${dbName} ===`);
    
    try {
      const client = new Client({
        host: 'localhost',
        port: 5432,
        database: dbName,
        user: 'postgres',
        password: 'Cosette1!2'
      });
      
      await client.connect();
      
      // Get table list
      const tables = await client.query(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"
      );
      
      console.log('Tables: ' + tables.rows.map(r => r.tablename).join(', '));
      
      // Get record counts for each table
      for (const table of tables.rows) {
        try {
          const count = await client.query(`SELECT COUNT(*) FROM ${table.tablename}`);
          console.log(`  ${table.tablename}: ${count.rows[0].count} records`);
        } catch (e) {
          console.log(`  ${table.tablename}: Error counting records`);
        }
      }
      
      await client.end();
      
    } catch (error) {
      console.log('Error: ' + error.message);
    }
  }
};

checkDatabaseContent().catch(console.error);
