// Direct test of the backend route logic
import { query } from './config/database.js';

async function testBackendLogic() {
  try {
    console.log('🧪 Testing backend logic directly...');
    
    // Simulate the route logic
    const will_bid = 'yes'; // Test case
    let whereClause = '';
    
    if (will_bid) {
      if (will_bid.toLowerCase() === 'yes') {
        whereClause = "WHERE UPPER(submission_state) = 'YES'";
      } else if (will_bid.toLowerCase() === 'no') {
        whereClause = "WHERE UPPER(submission_state) = 'NO'";
      } else if (will_bid.toLowerCase() === 'maybe') {
        whereClause = "WHERE UPPER(submission_state) = 'MAYBE'";
      } else {
        whereClause = "WHERE (UPPER(submission_state) = 'UNDECIDED' OR submission_state IS NULL)";
      }
    } else {
      whereClause = "WHERE (UPPER(submission_state) = 'UNDECIDED' OR submission_state IS NULL)";
    }
    
    const queryText = `
      SELECT project_id, name, submission_state
      FROM projects
      ${whereClause}
      LIMIT 5
    `;
    
    console.log('📋 Query:', queryText);
    
    const result = await query(queryText, []);
    console.log(`✅ Found ${result.rows.length} projects:`);
    result.rows.forEach(row => {
      console.log(`  - ${row.name}: ${row.submission_state}`);
    });
    
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

testBackendLogic();
