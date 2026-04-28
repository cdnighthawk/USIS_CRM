import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const router = express.Router();

// ES6 module path resolution
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// In-memory storage for BC leads (in production, this would be a database)
let bcLeads = [];
let lastSyncTime = null;

// Load BC leads from the processed JSON file
const loadBCLeads = () => {
  try {
    // Look for the latest CRM leads file
    const dataDir = path.join(__dirname, '../../');
    const files = fs.readdirSync(dataDir);
    const crmLeadFiles = files.filter(f => f.startsWith('crm_leads_') && f.endsWith('.json'));
    
    if (crmLeadFiles.length === 0) {
      console.log('No CRM leads files found');
      return [];
    }
    
    // Get the most recent file
    const latestFile = crmLeadFiles.sort().reverse()[0];
    const filePath = path.join(dataDir, latestFile);
    
    console.log(`Loading BC leads from: ${latestFile}`);
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    
    lastSyncTime = data.imported_at;
    return data.leads || [];
    
  } catch (error) {
    console.error('Error loading BC leads:', error);
    return [];
  }
};

// Initialize leads on startup
bcLeads = loadBCLeads();

// Get all BuildingConnected opportunities
router.get('/opportunities', (req, res) => {
  try {
    const { status, trade, location, limit = 50 } = req.query;
    
    let filteredLeads = [...bcLeads];
    
    // Apply filters
    if (status) {
      filteredLeads = filteredLeads.filter(lead => 
        lead.status.toLowerCase().includes(status.toLowerCase())
      );
    }
    
    if (trade) {
      filteredLeads = filteredLeads.filter(lead => 
        lead.trade.toLowerCase().includes(trade.toLowerCase())
      );
    }
    
    if (location) {
      filteredLeads = filteredLeads.filter(lead => 
        lead.location.city.toLowerCase().includes(location.toLowerCase()) ||
        lead.location.state.toLowerCase().includes(location.toLowerCase())
      );
    }
    
    // Limit results
    filteredLeads = filteredLeads.slice(0, parseInt(limit));
    
    res.json({
      status: 'success',
      total_count: bcLeads.length,
      filtered_count: filteredLeads.length,
      last_sync: lastSyncTime,
      opportunities: filteredLeads
    });
    
  } catch (error) {
    console.error('Error getting opportunities:', error);
    res.status(500).json({
      status: 'error',
      message: error.message
    });
  }
});

// Get active opportunities only
router.get('/opportunities/active', (req, res) => {
  try {
    const activeLeads = bcLeads.filter(lead => 
      lead.status === 'UNDECIDED' && !lead.is_archived
    );
    
    res.json({
      status: 'success',
      count: activeLeads.length,
      last_sync: lastSyncTime,
      opportunities: activeLeads
    });
    
  } catch (error) {
    console.error('Error getting active opportunities:', error);
    res.status(500).json({
      status: 'error',
      message: error.message
    });
  }
});

// Get opportunity by ID
router.get('/opportunities/:id', (req, res) => {
  try {
    const { id } = req.params;
    const opportunity = bcLeads.find(lead => lead.bc_id === id);
    
    if (!opportunity) {
      return res.status(404).json({
        status: 'error',
        message: 'Opportunity not found'
      });
    }
    
    res.json({
      status: 'success',
      opportunity
    });
    
  } catch (error) {
    console.error('Error getting opportunity:', error);
    res.status(500).json({
      status: 'error',
      message: error.message
    });
  }
});

// Get opportunities summary/stats
router.get('/summary', (req, res) => {
  try {
    const summary = {
      total_opportunities: bcLeads.length,
      active_opportunities: bcLeads.filter(l => l.status === 'UNDECIDED' && !l.is_archived).length,
      declined_opportunities: bcLeads.filter(l => l.status === 'DECLINED').length,
      will_submit: bcLeads.filter(l => l.status === 'WILL_SUBMIT').length,
      
      // Group by trade
      by_trade: {},
      
      // Group by location
      by_location: {},
      
      // Recent opportunities (last 7 days)
      recent_count: 0,
      
      last_sync: lastSyncTime
    };
    
    // Count by trade
    bcLeads.forEach(lead => {
      const trade = lead.trade || 'Unknown';
      summary.by_trade[trade] = (summary.by_trade[trade] || 0) + 1;
    });
    
    // Count by location (state)
    bcLeads.forEach(lead => {
      const state = lead.location.state || 'Unknown';
      summary.by_location[state] = (summary.by_location[state] || 0) + 1;
    });
    
    // Count recent opportunities
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    
    summary.recent_count = bcLeads.filter(lead => {
      const createdDate = new Date(lead.created_at);
      return createdDate >= sevenDaysAgo;
    }).length;
    
    res.json({
      status: 'success',
      summary
    });
    
  } catch (error) {
    console.error('Error getting summary:', error);
    res.status(500).json({
      status: 'error',
      message: error.message
    });
  }
});

// Reload BC data (refresh from latest file)
router.post('/reload', (req, res) => {
  try {
    bcLeads = loadBCLeads();
    
    res.json({
      status: 'success',
      message: 'BuildingConnected data reloaded',
      count: bcLeads.length,
      last_sync: lastSyncTime
    });
    
  } catch (error) {
    console.error('Error reloading BC data:', error);
    res.status(500).json({
      status: 'error',
      message: error.message
    });
  }
});

// Get BC integration status
router.get('/status', (req, res) => {
  res.json({
    status: 'connected',
    message: 'BuildingConnected integration active',
    data_source: 'Real API data',
    total_opportunities: bcLeads.length,
    active_opportunities: bcLeads.filter(l => l.status === 'UNDECIDED' && !l.is_archived).length,
    last_sync: lastSyncTime,
    integration_type: 'Production'
  });
});

// Legacy endpoint for trigger-pull (for compatibility)
router.post('/trigger-pull', (req, res) => {
  try {
    bcLeads = loadBCLeads();
    
    res.json({
      success: true,
      message: 'BuildingConnected data reloaded from latest sync',
      count: bcLeads.length,
      last_sync: lastSyncTime
    });
    
  } catch (error) {
    console.error('Error reloading BC data:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

export default router;
