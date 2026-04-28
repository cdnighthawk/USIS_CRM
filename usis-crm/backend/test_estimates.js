import { query } from './config/database.js';

async function testEstimates() {
  try {
    // Check submission states
    console.log('=== Submission States ===');
    const submissionStates = await query(`
      SELECT submission_state, COUNT(*) as count
      FROM projects 
      GROUP BY submission_state
      ORDER BY count DESC
    `);
    console.log('Submission states:');
    submissionStates.rows.forEach(row => {
      console.log(`${row.submission_state}: ${row.count}`);
    });

    // Check projects with WILL_SUBMIT
    console.log('\n=== Projects with WILL_SUBMIT ===');
    const willSubmitProjects = await query(
      `SELECT project_id, name, submission_state, is_archived 
       FROM projects 
       WHERE submission_state = $1`, 
      ['WILL_SUBMIT']
    );
    console.log(`Projects with WILL_SUBMIT: ${willSubmitProjects.rows.length}`);
    willSubmitProjects.rows.forEach(row => {
      console.log(`ID: ${row.project_id}, Name: ${row.name}, Submission: ${row.submission_state}, Archived: ${row.is_archived}`);
    });

    // Check if we need to change some projects to WILL_SUBMIT for testing
    console.log('\n=== Sample Projects for Testing ===');
    const sampleProjects = await query(`
      SELECT project_id, name, submission_state, is_archived, outcome_state
      FROM projects 
      WHERE is_archived = false OR is_archived IS NULL
      LIMIT 5
    `);
    console.log(`Non-archived projects: ${sampleProjects.rows.length}`);
    sampleProjects.rows.forEach(row => {
      console.log(`ID: ${row.project_id}, Name: ${row.name}, Submission: ${row.submission_state}, Outcome: ${row.outcome_state}, Archived: ${row.is_archived}`);
    });

  } catch (error) {
    console.error('Error:', error.message);
  }
  process.exit(0);
}

testEstimates();
