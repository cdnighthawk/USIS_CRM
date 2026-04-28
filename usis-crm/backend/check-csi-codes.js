import { query } from './config/database.js';

(async () => {
  try {
    const result = await query(`
      SELECT column_name, data_type
      FROM information_schema.columns 
      WHERE table_name='csi_cost_codes' 
      ORDER BY ordinal_position
    `);
    console.log('Columns in csi_cost_codes:');
    result.rows.forEach(r => console.log(`  - ${r.column_name}: ${r.data_type}`));
    
    // Try a sample query
    const sample = await query('SELECT * FROM csi_cost_codes LIMIT 1');
    console.log('\nSample record:');
    if (sample.rows.length > 0) {
      console.log(sample.rows[0]);
    } else {
      console.log('Table is empty');
    }
    
    process.exit(0);
  } catch(e) {
    console.error('Error:', e.message);
    process.exit(1);
  }
})();
