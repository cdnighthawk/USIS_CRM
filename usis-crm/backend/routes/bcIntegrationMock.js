import express from 'express';
import fetch from 'node-fetch';
const router = express.Router();

const PYTHON_SERVER_URL = 'http://localhost:5000';

// Trigger BuildingConnected data pull (calls Python server)
router.post('/trigger-pull', async (req, res) => {
  try {
    console.log('Calling Python BC integration server...');
    
    // Call the Python Flask server
    const response = await fetch(`${PYTHON_SERVER_URL}/trigger-pull`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      }
    });
    
    const result = await response.json();
    console.log('Python server response:', result);
    
    if (response.ok) {
      res.json(result);
    } else {
      res.status(response.status).json(result);
    }
    
  } catch (error) {
    console.error('Error calling Python BC server:', error);
    res.status(500).json({
      status: 'error',
      message: `Error connecting to BuildingConnected service: ${error.message}`,
      python_server_available: false
    });
  }
});

// Check BC integration service status (calls Python server)
router.get('/status', async (req, res) => {
  try {
    // Try to call the Python server
    const response = await fetch(`${PYTHON_SERVER_URL}/status`);
    const result = await response.json();
    
    if (response.ok) {
      res.json(result);
    } else {
      res.status(response.status).json(result);
    }
    
  } catch (error) {
    console.error('Error checking Python BC server status:', error);
    res.json({
      status: 'error',
      message: 'Python BuildingConnected service is not available',
      python_server_available: false,
      error: error.message
    });
  }
});

// Get OAuth authorization URL
router.get('/auth-url', async (req, res) => {
  try {
    const response = await fetch(`${PYTHON_SERVER_URL}/auth-url`);
    const result = await response.json();
    
    if (response.ok) {
      res.json(result);
    } else {
      res.status(response.status).json(result);
    }
    
  } catch (error) {
    console.error('Error getting auth URL:', error);
    res.status(500).json({
      status: 'error',
      message: `Error getting authorization URL: ${error.message}`
    });
  }
});

export default router;
