const { Client } = require('pg');
require('dotenv').config();

async function testConnection() {
    console.log('🔍 Testing database connection...');
    console.log('Environment variables:');
    console.log('  DB_HOST:', process.env.DB_HOST);
    console.log('  DB_PORT:', process.env.DB_PORT);
    console.log('  DB_USER:', process.env.DB_USER);
    console.log('  DB_PASSWORD:', process.env.DB_PASSWORD ? '***masked***' : 'undefined');
    
    const client = new Client({
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT) || 5432,
        database: 'crm_leads', // Test with one of our new databases
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || 'password',
    });

    try {
        await client.connect();
        console.log('✅ Database connection successful!');
        
        const result = await client.query('SELECT current_database(), current_user, now()');
        console.log('📊 Connection details:', result.rows[0]);
        
        await client.end();
        console.log('✅ Connection test completed successfully');
        
    } catch (err) {
        console.error('❌ Database connection failed:', err.message);
        console.error('Full error:', err);
    }
}

testConnection();
