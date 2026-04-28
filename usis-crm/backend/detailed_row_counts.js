const { Client } = require('pg');

const getDetailedTableCounts = async () => {
  const databases = [
    { name: 'crm_leads', description: 'Leads/Opportunities Database' },
    { name: 'crm_estimates', description: 'Active Estimates Database' },
    { name: 'crm_active', description: 'Active Construction Database' }
  ];
  
  console.log('🔍 Detailed Row Count Analysis - 3 Project Databases');
  console.log('====================================================');
  console.log(`⏰ Checked at: ${new Date().toLocaleString()}\n`);
  
  let totalRows = 0;
  
  for (const database of databases) {
    console.log(`📊 ${database.description}`);
    console.log(`📂 Database: ${database.name}`);
    console.log('─'.repeat(50));
    
    try {
      const client = new Client({
        host: 'localhost',
        port: 5432,
        database: database.name,
        user: 'postgres',
        password: 'Cosette1!2'
      });
      
      await client.connect();
      
      // Get all tables with their row counts
      const tablesQuery = `
        SELECT 
          schemaname,
          tablename,
          n_tup_ins as total_inserts,
          n_tup_upd as total_updates,
          n_tup_del as total_deletes,
          n_live_tup as live_rows,
          n_dead_tup as dead_rows
        FROM pg_stat_user_tables 
        ORDER BY n_live_tup DESC, tablename
      `;
      
      const tables = await client.query(tablesQuery);
      
      if (tables.rows.length === 0) {
        console.log('   ⚠️  No user tables found or no statistics available');
      } else {
        let dbTotal = 0;
        
        for (const table of tables.rows) {
          const liveRows = parseInt(table.live_rows) || 0;
          const deadRows = parseInt(table.dead_rows) || 0;
          const totalInserts = parseInt(table.total_inserts) || 0;
          const totalUpdates = parseInt(table.total_updates) || 0;
          const totalDeletes = parseInt(table.total_deletes) || 0;
          
          dbTotal += liveRows;
          
          console.log(`   📋 ${table.tablename}:`);
          console.log(`      Live Rows: ${liveRows.toLocaleString()}`);
          
          if (deadRows > 0) {
            console.log(`      Dead Rows: ${deadRows.toLocaleString()}`);
          }
          
          if (totalInserts > 0 || totalUpdates > 0 || totalDeletes > 0) {
            console.log(`      Activity: ${totalInserts} inserts, ${totalUpdates} updates, ${totalDeletes} deletes`);
          }
          
          // Get sample data if table has rows
          if (liveRows > 0) {
            try {
              const sampleQuery = `SELECT COUNT(*) as exact_count FROM ${table.tablename}`;
              const exactCount = await client.query(sampleQuery);
              const exactRows = parseInt(exactCount.rows[0].exact_count);
              
              if (exactRows !== liveRows) {
                console.log(`      Exact Count: ${exactRows.toLocaleString()} (statistics may be outdated)`);
              }
              
              // Get column info for tables with data
              const columnsQuery = `
                SELECT column_name, data_type 
                FROM information_schema.columns 
                WHERE table_name = $1 AND table_schema = 'public'
                ORDER BY ordinal_position
                LIMIT 5
              `;
              const columns = await client.query(columnsQuery, [table.tablename]);
              const columnNames = columns.rows.map(c => c.column_name).join(', ');
              console.log(`      Columns: ${columnNames}${columns.rows.length >= 5 ? '...' : ''}`);
              
            } catch (e) {
              console.log(`      Error getting exact count: ${e.message}`);
            }
          }
          
          console.log('');
        }
        
        console.log(`   📊 Database Total: ${dbTotal.toLocaleString()} live rows`);
        totalRows += dbTotal;
      }
      
      await client.end();
      
    } catch (error) {
      console.log(`   ❌ Error accessing database: ${error.message}`);
    }
    
    console.log('\n' + '='.repeat(60) + '\n');
  }
  
  console.log(`🎯 GRAND TOTAL: ${totalRows.toLocaleString()} rows across all 3 databases`);
  console.log('='.repeat(60));
};

getDetailedTableCounts().catch(console.error);
