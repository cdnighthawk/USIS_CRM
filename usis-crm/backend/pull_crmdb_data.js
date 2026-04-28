import { query } from './config/database.js';
import fs from 'fs';
import path from 'path';

// CRMDB Data Extraction Script
// This script pulls comprehensive data from the projects database

const EXPORT_DIR = './exports';

// Ensure export directory exists
if (!fs.existsSync(EXPORT_DIR)) {
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
}

async function pullProjectsData() {
  console.log('🔄 Starting CRMDB projects data extraction...\n');

  try {
    // 1. Get basic database stats
    console.log('📊 Database Statistics:');
    console.log('=' .repeat(50));
    
    const totalProjects = await query('SELECT COUNT(*) as count FROM projects');
    console.log(`Total Projects: ${totalProjects.rows[0].count}`);
    
    const activeProjects = await query('SELECT COUNT(*) as count FROM projects WHERE active_construction = true');
    console.log(`Active Construction: ${activeProjects.rows[0].count}`);
    
    const archivedProjects = await query('SELECT COUNT(*) as count FROM projects WHERE is_archived = true');
    console.log(`Archived Projects: ${archivedProjects.rows[0].count}`);
    
    // 2. Submission State Analysis
    console.log('\n📋 Submission State Breakdown:');
    console.log('=' .repeat(50));
    
    const submissionStates = await query(`
      SELECT submission_state, COUNT(*) as count
      FROM projects 
      WHERE submission_state IS NOT NULL
      GROUP BY submission_state 
      ORDER BY count DESC
    `);
    
    submissionStates.rows.forEach(row => {
      console.log(`${row.submission_state}: ${row.count}`);
    });
    
    // 3. Market Sector Analysis
    console.log('\n🏢 Market Sector Analysis:');
    console.log('=' .repeat(50));
    
    const marketSectors = await query(`
      SELECT market_sector, COUNT(*) as count
      FROM projects 
      WHERE market_sector IS NOT NULL
      GROUP BY market_sector 
      ORDER BY count DESC
      LIMIT 10
    `);
    
    marketSectors.rows.forEach(row => {
      console.log(`${row.market_sector}: ${row.count}`);
    });
    
    // 4. Client Analysis
    console.log('\n👥 Top Clients:');
    console.log('=' .repeat(50));
    
    const topClients = await query(`
      SELECT client, COUNT(*) as count
      FROM projects 
      WHERE client IS NOT NULL
      GROUP BY client 
      ORDER BY count DESC
      LIMIT 10
    `);
    
    topClients.rows.forEach(row => {
      console.log(`${row.client}: ${row.count}`);
    });
    
    // 5. Financial Analysis (Skip for now due to data format issues)
    console.log('\n💰 Financial Overview:');
    console.log('=' .repeat(50));
    console.log('Skipping financial analysis due to data format issues in ROM field');
    const finStats = {
      projects_with_rom: 'N/A',
      total_rom: 'N/A',
      avg_rom: 'N/A',
      min_rom: 'N/A',
      max_rom: 'N/A'
    };
    
    // 6. Pull Active Leads (Potential Estimates)
    console.log('\n📝 Extracting Active Leads:');
    console.log('=' .repeat(50));
    
    const activeLeads = await query(`
      SELECT project_id, name, number, client, location, due_date, 
             submission_state, win_probability, rom, trade_name,
             market_sector, architect, engineer, property_owner,
             created_at, updated_at
      FROM projects
      WHERE (UPPER(submission_state) IN ('UNDECIDED', 'WILL_SUBMIT', 'CONSIDERING') 
             OR submission_state IS NULL)
        AND is_archived = false
      ORDER BY created_at DESC
      LIMIT 500
    `);
    
    console.log(`Found ${activeLeads.rows.length} active leads`);
    
    // Export active leads to JSON
    const leadsData = {
      extracted_at: new Date().toISOString(),
      total_count: activeLeads.rows.length,
      leads: activeLeads.rows.map(row => ({
        id: row.project_id,
        name: row.name,
        number: row.number,
        client: row.client,
        location: row.location,
        dueDate: row.due_date,
        submissionState: row.submission_state,
        winProbability: parseFloat(row.win_probability || 0),
        estimatedValue: parseFloat(row.rom || 0),
        trade: row.trade_name,
        marketSector: row.market_sector,
        architect: row.architect,
        engineer: row.engineer,
        propertyOwner: row.property_owner,
        createdAt: row.created_at,
        updatedAt: row.updated_at
      }))
    };
    
    const leadsFilename = `active_leads_${new Date().toISOString().slice(0,10)}.json`;
    fs.writeFileSync(path.join(EXPORT_DIR, leadsFilename), JSON.stringify(leadsData, null, 2));
    console.log(`✅ Exported to: ${leadsFilename}`);
    
    // 7. Pull Won Projects
    console.log('\n🏆 Extracting Won Projects:');
    console.log('=' .repeat(50));
    
    const wonProjects = await query(`
      SELECT project_id, name, number, client, location, 
             submission_state, win_probability, rom, trade_name,
             market_sector, active_construction, created_at
      FROM projects
      WHERE UPPER(submission_state) = 'WON' 
         OR active_construction = true
      ORDER BY created_at DESC
      LIMIT 200
    `);
    
    console.log(`Found ${wonProjects.rows.length} won projects`);
    
    const wonData = {
      extracted_at: new Date().toISOString(),
      total_count: wonProjects.rows.length,
      projects: wonProjects.rows
    };
    
    const wonFilename = `won_projects_${new Date().toISOString().slice(0,10)}.json`;
    fs.writeFileSync(path.join(EXPORT_DIR, wonFilename), JSON.stringify(wonData, null, 2));
    console.log(`✅ Exported to: ${wonFilename}`);
    
    // 8. Recent Projects Summary
    console.log('\n⏰ Recent Projects (Last 30 Days):');
    console.log('=' .repeat(50));
    
    const recentProjects = await query(`
      SELECT submission_state, COUNT(*) as count
      FROM projects
      WHERE created_at >= NOW() - INTERVAL '30 days'
      GROUP BY submission_state
      ORDER BY count DESC
    `);
    
    recentProjects.rows.forEach(row => {
      console.log(`${row.submission_state || 'NULL'}: ${row.count}`);
    });
    
    // 9. Export comprehensive dataset
    console.log('\n📦 Extracting Comprehensive Dataset:');
    console.log('=' .repeat(50));
    
    const allProjects = await query(`
      SELECT project_id, name, number, client, location, status,
             submission_state, is_archived, priority, market_sector,
             win_probability, rom, trade_name, architect, engineer,
             property_owner, due_date, created_at, updated_at,
             active_construction, location_city, location_state,
             owning_office_id
      FROM projects
      WHERE is_archived = false
      ORDER BY created_at DESC
      LIMIT 1000
    `);
    
    const comprehensiveData = {
      extracted_at: new Date().toISOString(),
      database_stats: {
        total_projects: totalProjects.rows[0].count,
        active_construction: activeProjects.rows[0].count,
        archived: archivedProjects.rows[0].count,
        exported_count: allProjects.rows.length
      },
      submission_states: submissionStates.rows,
      market_sectors: marketSectors.rows,
      top_clients: topClients.rows,
      financial_stats: finStats,
      projects: allProjects.rows
    };
    
    const comprehensiveFilename = `crmdb_comprehensive_${new Date().toISOString().slice(0,10)}.json`;
    fs.writeFileSync(path.join(EXPORT_DIR, comprehensiveFilename), JSON.stringify(comprehensiveData, null, 2));
    console.log(`✅ Exported comprehensive dataset to: ${comprehensiveFilename}`);
    
    console.log('\n🎉 Data extraction completed successfully!');
    console.log(`📁 All files saved to: ${path.resolve(EXPORT_DIR)}`);
    
  } catch (error) {
    console.error('❌ Error extracting data:', error);
    console.error('Error details:', error.message);
  }
}

// Run the extraction
pullProjectsData().then(() => {
  process.exit(0);
}).catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
