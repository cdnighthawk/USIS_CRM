const { Pool } = require('pg');
require('dotenv').config();

// Database connection configurations
const dbConfigs = {
  leads: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 5432,
    database: process.env.LEADS_DB_NAME || 'crm_leads',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'password',
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  },
  estimates: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 5432,
    database: process.env.ESTIMATES_DB_NAME || 'crm_estimates',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'password',
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  },
  active: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 5432,
    database: process.env.ACTIVE_DB_NAME || 'crm_active',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'password',
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  }
};

// Create connection pools for each database
const pools = {
  leads: new Pool(dbConfigs.leads),
  estimates: new Pool(dbConfigs.estimates),
  active: new Pool(dbConfigs.active)
};

// Error handling for each pool
Object.keys(pools).forEach(dbName => {
  pools[dbName].on('error', (err, client) => {
    console.error(`Unexpected error on ${dbName} database idle client:`, err);
  });
});

// Helper function for queries with specific database
const query = async (dbName, text, params) => {
  const start = Date.now();
  try {
    if (!pools[dbName]) {
      throw new Error(`Database pool '${dbName}' not found. Available: ${Object.keys(pools).join(', ')}`);
    }
    
    const res = await pools[dbName].query(text, params);
    const duration = Date.now() - start;
    console.log(`Executed query on ${dbName} database:`, { 
      text: text.substring(0, 100) + (text.length > 100 ? '...' : ''), 
      duration, 
      rows: res.rowCount 
    });
    return res;
  } catch (err) {
    console.error(`Database query error on ${dbName}:`, err);
    throw err;
  }
};

// Database-specific query functions
const queryLeads = (text, params) => query('leads', text, params);
const queryEstimates = (text, params) => query('estimates', text, params);
const queryActive = (text, params) => query('active', text, params);

// Function to test all database connections
const testConnections = async () => {
  const results = {};
  
  for (const [dbName, pool] of Object.entries(pools)) {
    try {
      const client = await pool.connect();
      await client.query('SELECT NOW()');
      client.release();
      results[dbName] = { status: 'connected', message: 'Successfully connected' };
      console.log(`✅ ${dbName} database connected successfully`);
    } catch (err) {
      results[dbName] = { status: 'error', message: err.message };
      console.error(`❌ ${dbName} database connection failed:`, err.message);
    }
  }
  
  return results;
};

// Function to close all connections
const closeAllConnections = async () => {
  for (const [dbName, pool] of Object.entries(pools)) {
    try {
      await pool.end();
      console.log(`${dbName} database pool closed`);
    } catch (err) {
      console.error(`Error closing ${dbName} database pool:`, err);
    }
  }
};

// Database migration/setup function
const setupDatabases = async () => {
  console.log('🔧 Setting up multi-database architecture...');
  
  // Test connections first
  const connectionResults = await testConnections();
  
  // Report connection status
  const connectedDbs = Object.keys(connectionResults).filter(
    db => connectionResults[db].status === 'connected'
  );
  
  console.log(`📊 Database Status: ${connectedDbs.length}/3 databases connected`);
  console.log('✅ Connected:', connectedDbs.join(', '));
  
  const failedDbs = Object.keys(connectionResults).filter(
    db => connectionResults[db].status === 'error'
  );
  
  if (failedDbs.length > 0) {
    console.log('❌ Failed:', failedDbs.join(', '));
    console.log('💡 Make sure PostgreSQL is running and databases exist');
  }
  
  return connectionResults;
};

module.exports = {
  pools,
  query,
  queryLeads,
  queryEstimates,
  queryActive,
  testConnections,
  closeAllConnections,
  setupDatabases,
  dbConfigs
};
