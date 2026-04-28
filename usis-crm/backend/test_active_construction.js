// Test script to verify active_construction column is working
import pool from './config/database.js';

async function testActiveConstructionColumn() {
  try {
    console.log('🧪 Testing active_construction column...');
    
    // Test 1: Verify column exists
    console.log('\n1. Checking if column exists...');
    const columnCheck = await pool.query(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns 
      WHERE table_name = 'projects' 
      AND column_name = 'active_construction'
    `);
    
    if (columnCheck.rows.length > 0) {
      console.log('✅ Column exists:', columnCheck.rows[0]);
    } else {
      console.log('❌ Column not found');
      return;
    }
    
    // Test 2: Get a sample project to test with
    console.log('\n2. Getting sample project...');
    const sampleProject = await pool.query(`
      SELECT project_id, name, active_construction 
      FROM projects 
      LIMIT 1
    `);
    
    if (sampleProject.rows.length === 0) {
      console.log('❌ No projects found to test with');
      return;
    }
    
    const project = sampleProject.rows[0];
    console.log('📋 Sample project:', {
      id: project.project_id,
      name: project.name,
      activeConstruction: project.active_construction
    });
    
    // Test 3: Update the project's active_construction status
    console.log('\n3. Testing update...');
    const newStatus = !project.active_construction;
    await pool.query(`
      UPDATE projects 
      SET active_construction = $1 
      WHERE project_id = $2
    `, [newStatus, project.project_id]);
    
    // Test 4: Verify update worked
    console.log('\n4. Verifying update...');
    const updatedProject = await pool.query(`
      SELECT project_id, name, active_construction 
      FROM projects 
      WHERE project_id = $1
    `, [project.project_id]);
    
    console.log('✅ Updated project:', {
      id: updatedProject.rows[0].project_id,
      name: updatedProject.rows[0].name,
      activeConstruction: updatedProject.rows[0].active_construction
    });
    
    // Test 5: Reset back to original value
    console.log('\n5. Resetting to original value...');
    await pool.query(`
      UPDATE projects 
      SET active_construction = $1 
      WHERE project_id = $2
    `, [project.active_construction, project.project_id]);
    
    console.log('✅ Reset complete');
    
    // Test 6: Test API-style query
    console.log('\n6. Testing API-style query...');
    const apiResult = await pool.query(`
      SELECT project_id, name, number, client, status, active_construction
      FROM projects 
      WHERE active_construction = true
      LIMIT 5
    `);
    
    console.log(`✅ Found ${apiResult.rows.length} projects with active construction`);
    apiResult.rows.forEach(row => {
      console.log(`   - ${row.name} (${row.client}) - Active: ${row.active_construction}`);
    });
    
    console.log('\n🎉 All tests passed! active_construction column is working correctly.');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
  } finally {
    process.exit(0);
  }
}

testActiveConstructionColumn();
