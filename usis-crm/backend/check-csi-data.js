import pkg from 'pg';
const { Client } = pkg;

const client = new Client({
  user: 'postgres',
  password: 'Cosette1!2',
  host: 'localhost',
  port: 5432,
  database: 'crm_active'
});

client.connect().then(() => {
  console.log('Connected to PostgreSQL');
  
  client.query('SELECT COUNT(*) FROM csi_cost_codes', (err, result) => {
    if (err) {
      console.error('Error querying csi_cost_codes:', err.message);
    } else {
      console.log('Total CSI codes in DB:', result.rows[0].count);
      
      client.query('SELECT code, title, division FROM csi_cost_codes LIMIT 10', (err, result) => {
        if (err) {
          console.error('Error:', err.message);
        } else {
          console.log('Sample codes:');
          result.rows.forEach(row => console.log(`  ${row.code} - ${row.title}`));
        }
        client.end();
        process.exit(0);
      });
    }
  });
}).catch(err => {
  console.error('Connection error:', err.message);
  process.exit(1);
});
