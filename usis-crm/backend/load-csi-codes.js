import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pkg from 'pg';
import { parse } from 'csv-parse/sync';

const { Client } = pkg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const client = new Client({
  user: 'postgres',
  password: 'Cosette1!2',
  host: 'localhost',
  port: 5432,
  database: 'crm_active'
});

async function loadCSICodes() {
  try {
    await client.connect();
    console.log('Connected to PostgreSQL');

    // Read CSV file
    const csvPath = path.join(__dirname, 'JobCost Codes.csv');
    const csvContent = fs.readFileSync(csvPath, 'utf-8');
    const records = parse(csvContent, { columns: true });

    console.log(`Loaded ${records.length} records from CSV`);

    // Clear existing data
    await client.query('TRUNCATE TABLE csi_cost_codes');
    console.log('Cleared existing CSI codes');

    // Insert new records
    let inserted = 0;
    for (const record of records) {
      const { Code, Title, Level } = record;
      
      // Extract division from code (first two digits)
      const division = Code.split(' ')[0];
      
      try {
        await client.query(
          `INSERT INTO csi_cost_codes (code, division, title, is_active)
           VALUES ($1, $2, $3, $4)`,
          [Code, division, Title, true]
        );
        inserted++;
      } catch (err) {
        console.error(`Error inserting ${Code}:`, err.message);
      }
    }

    console.log(`Successfully inserted ${inserted} CSI codes`);

    // Verify the count
    const result = await client.query('SELECT COUNT(*) FROM csi_cost_codes');
    console.log(`Total codes in database: ${result.rows[0].count}`);

  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

loadCSICodes();
