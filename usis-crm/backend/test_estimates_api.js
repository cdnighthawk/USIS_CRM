// Test the estimates API endpoint
import { query } from './config/database.js';

async function testEstimatesAPI() {
  try {
    console.log('🧪 Testing estimates API query...\n');
    
    const result = await query(`
      SELECT 
        project_id,
        project_number,
        name,
        client,
        status,
        submission_state,
        outcome_state,
        priority,
        due_date,
        due_at,
        rom,
        win_probability,
        location,
        location_city,
        location_state,
        trade_name,
        market_sector,
        architect,
        engineer,
        property_owner,
        project_information,
        created_at,
        updated_at,
        invited_at,
        expected_start_at,
        expected_finish_at,
        contract_start_at,
        contract_duration,
        average_crew_size,
        estimating_hours,
        fee_percentage,
        profit_margin,
        final_value,
        follow_up_at,
        job_walk_at,
        rfis_due_at,
        project_size,
        is_nda_required,
        project_is_public,
        is_sealed_bidding,
        request_type,
        source,
        default_currency,
        owning_office_id
       FROM projects 
       WHERE (is_archived = false OR is_archived IS NULL)
       AND submission_state IN ('UNDECIDED', 'WILL_SUBMIT', 'CONSIDERING')
       ORDER BY due_date ASC, created_at DESC
       LIMIT 5
    `);

    console.log(`📊 Found ${result.rows.length} estimates:`);
    
    result.rows.forEach((row, index) => {
      console.log(`\n${index + 1}. ID: ${row.project_id}`);
      console.log(`   Name: ${row.name}`);
      console.log(`   Client: ${row.client || 'N/A'}`);
      console.log(`   Submission State: ${row.submission_state}`);
      console.log(`   Outcome State: ${row.outcome_state || 'N/A'}`);
      console.log(`   Location: ${row.location_city || 'N/A'}, ${row.location_state || 'N/A'}`);
      console.log(`   ROM: $${row.rom || '0'}`);
      console.log(`   Due Date: ${row.due_at || row.due_date || 'N/A'}`);
      console.log(`   Archived: ${row.is_archived}`);
    });

    console.log('\n✅ Estimates API query working correctly!');
    
  } catch (error) {
    console.error('❌ Error testing estimates API:', error);
  }
}

testEstimatesAPI();
