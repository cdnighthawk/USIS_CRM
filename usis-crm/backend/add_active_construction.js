import pool from './config/database.js';
import fs from 'fs';

async function addActiveConstructionColumn() {
  try {
    console.log('Adding active_construction column to projects table...');
    
    // Read the SQL script
    const sql = fs.readFileSync('./scripts/add_active_construction_column.sql', 'utf8');
    
    // Execute the SQL
    await pool.query(sql);
    
    console.log('✅ Successfully added active_construction column to projects table');
    
    // Verify the column was added
    const verifyResult = await pool.query(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns 
      WHERE table_name = 'projects' 
      AND column_name = 'active_construction'
    `);
    
    if (verifyResult.rows.length > 0) {
      console.log('✅ Column verification successful:', verifyResult.rows[0]);
    } else {
      console.log('❌ Column not found in verification check');
    }
    
  } catch (error) {
    if (error.message.includes('column "active_construction" of relation "projects" already exists')) {
      console.log('ℹ️ Column "active_construction" already exists in projects table');
    } else {
      console.error('❌ Error adding column:', error.message);
    }
  } finally {
    process.exit(0);
  }
}

addActiveConstructionColumn();
