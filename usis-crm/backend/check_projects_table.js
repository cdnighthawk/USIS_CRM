import { query } from './config/database.js';

async function checkProjectsTable() {
  try {
    console.log('🔍 Checking projects table structure...');
    
    const result = await query(`
      SELECT column_name, data_type, is_nullable, column_default 
      FROM information_schema.columns 
      WHERE table_name = 'projects' 
      ORDER BY ordinal_position
    `);
    
    console.log('📊 Projects table structure:');
    result.rows.forEach(row => {
      console.log(`  ${row.column_name}: ${row.data_type} ${row.is_nullable === 'NO' ? 'NOT NULL' : 'NULL'}`);
    });
    
    // Also check for any BC-related columns
    const bcColumns = await query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'projects' 
      AND column_name LIKE '%bc%' OR column_name LIKE '%building%'
    `);
    
    if (bcColumns.rows.length > 0) {
      console.log('\n🏗️ BuildingConnected-related columns found:');
      bcColumns.rows.forEach(row => {
        console.log(`  ${row.column_name}`);
      });
    }
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

checkProjectsTable();
