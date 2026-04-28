import pkg from 'pg';

const { Client } = pkg;

const client = new Client({
  user: 'postgres',
  password: 'Cosette1!2',
  host: 'localhost',
  port: 5432,
  database: 'crm_active'
});

async function createTableAndLoad() {
  try {
    await client.connect();
    console.log('Connected to PostgreSQL');

    // Create table if it doesn't exist
    const createTableSQL = `
      CREATE TABLE IF NOT EXISTS csi_cost_codes (
        id SERIAL PRIMARY KEY,
        code VARCHAR(20) UNIQUE NOT NULL,
        division VARCHAR(10),
        title VARCHAR(255),
        description TEXT,
        notes TEXT,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `;

    await client.query(createTableSQL);
    console.log('Table created or verified');

    // Clear existing data
    await client.query('TRUNCATE TABLE csi_cost_codes');
    console.log('Cleared existing data');

  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

createTableAndLoad();
