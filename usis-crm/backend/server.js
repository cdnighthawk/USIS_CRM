const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
require('dotenv').config();

// Import multi-database configuration
const { setupDatabases, testConnections } = require('./config/multiDatabase');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// Routes
app.get('/', (req, res) => {
    res.json({ 
        message: 'USIS CRM Backend Server is running!',
        timestamp: new Date().toISOString(),
        version: '1.0.0',
        databases: {
            leads: process.env.LEADS_DB_NAME || 'crm_leads',
            estimates: process.env.ESTIMATES_DB_NAME || 'crm_estimates',
            active: process.env.ACTIVE_DB_NAME || 'crm_active'
        }
    });
});

app.get('/health', (req, res) => {
    res.json({ 
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
    });
});

// Database health check endpoint
app.get('/health/databases', async (req, res) => {
    try {
        const connectionResults = await testConnections();
        const allConnected = Object.values(connectionResults).every(
            result => result.status === 'connected'
        );
        
        res.json({
            status: allConnected ? 'healthy' : 'degraded',
            databases: connectionResults,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        res.status(500).json({
            status: 'error',
            message: 'Failed to check database connections',
            error: err.message
        });
    }
});

// Basic project routes - test endpoints for multi-database system
app.get('/api/projects/leads', async (req, res) => {
    try {
        const { queryLeads } = require('./config/multiDatabase');
        const result = await queryLeads('SELECT COUNT(*) as count FROM projects');
        res.json({
            success: true,
            database: 'crm_leads',
            count: result.rows[0].count,
            message: 'Leads database connected successfully'
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
});

app.get('/api/projects/estimates', async (req, res) => {
    try {
        const { queryEstimates } = require('./config/multiDatabase');
        const result = await queryEstimates('SELECT COUNT(*) as count FROM projects');
        res.json({
            success: true,
            database: 'crm_estimates',
            count: result.rows[0].count,
            message: 'Estimates database connected successfully'
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
});

app.get('/api/projects/active', async (req, res) => {
    try {
        const { queryActive } = require('./config/multiDatabase');
        const result = await queryActive('SELECT COUNT(*) as count FROM projects');
        res.json({
            success: true,
            database: 'crm_active',
            count: result.rows[0].count,
            message: 'Active projects database connected successfully'
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
});

// Import route files if they exist
try {
    const projectsRouter = require('./routes/projects');
    app.use('/api/projects', projectsRouter);
    console.log('✅ Projects routes loaded successfully');
} catch (error) {
    console.log('⚠️  Projects routes not loaded:', error.message);
    console.log('Using basic project endpoints instead');
}

// Error handling middleware
app.use((err, req, res, next) => {
    console.error('Server Error:', err.stack);
    res.status(500).json({ 
        success: false,
        message: 'Something went wrong!',
        error: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error'
    });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ 
        success: false,
        message: `Route ${req.method} ${req.path} not found`
    });
});

// Start server with database initialization
async function startServer() {
    try {
        // Initialize database connections
        console.log('🔄 Initializing multi-database system...');
        await setupDatabases();
        
        // Start the server
        app.listen(PORT, () => {
            console.log(`🚀 USIS Construction CRM Server running on port ${PORT}`);
            console.log(`📊 Health check: http://localhost:${PORT}/health`);
            console.log(`🗄️  Database health: http://localhost:${PORT}/health/databases`);
            console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
            console.log(`📝 API Base URL: http://localhost:${PORT}/api`);
            console.log('\n📊 Multi-Database System Active:');
            console.log(`  🔍 Leads: ${process.env.LEADS_DB_NAME || 'crm_leads'}`);
            console.log(`  📋 Estimates: ${process.env.ESTIMATES_DB_NAME || 'crm_estimates'}`);
            console.log(`  🚧 Active Projects: ${process.env.ACTIVE_DB_NAME || 'crm_active'}`);
        });
        
    } catch (err) {
        console.error('❌ Failed to start server:', err.message);
        console.log('💡 Make sure PostgreSQL is running and check your database configuration');
        process.exit(1);
    }
}

// Start the server
startServer();

module.exports = app;
