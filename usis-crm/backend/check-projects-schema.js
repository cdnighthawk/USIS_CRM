import { query } from './config/database.js';

async function checkSchema() {
  try {
    const result = await query(`
      SELECT column_name, data_type, is_nullable 
      FROM information_schema.columns 
      WHERE table_name = 'projects' AND table_schema = 'public'
      ORDER BY ordinal_position
    `);
    
    console.log('Projects table columns:');
    result.rows.forEach(row => {
      console.log(`  - ${row.column_name}: ${row.data_type} ${row.is_nullable === 'NO' ? 'NOT NULL' : 'NULLABLE'}`);
    });

    // Try a simple select
    const projectResult = await query('SELECT * FROM projects LIMIT 1');
    console.log(`\nTotal projects: ${projectResult.rowCount}`);
    if (projectResult.rowCount > 0) {
      console.log('First project:', projectResult.rows[0]);
    }
  } catch (error) {
    console.error('Error:', error.message);
  }
  process.exit(0);
}

checkSchema();
