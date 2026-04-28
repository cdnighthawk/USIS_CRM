import express from 'express';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

// Login route
router.post('/login', (req, res) => {
  console.log('=== LOGIN REQUEST ===');
  console.log('Request body:', JSON.stringify(req.body, null, 2));
  console.log('Headers:', req.headers);
  
  const { email, password, username } = req.body || {};
  const loginIdentifier = email || username;
  
  console.log('Extracted fields:', { email, password, username, loginIdentifier });
  console.log('Checking against: charles@gousis.com / USISAdmin2024!');
  console.log('Email match:', email === 'charles@gousis.com');
  console.log('Password match:', password === 'USISAdmin2024!');
  
  // Mock authentication for development
  if ((loginIdentifier === 'charles@gousis.com' && password === 'USISAdmin2024!') ||
      (loginIdentifier === 'admin@usis.com' && password === 'admin')) {
    
    console.log('✓ Login successful!');
    
    const mockUser = {
      user_id: '1',
      email: loginIdentifier,
      full_name: 'Admin User',
      role: 'admin',
      status: 'active'
    };
    
    const mockToken = 'mock-jwt-token-' + Date.now();
    
    res.json({
      success: true,
      token: mockToken,
      data: mockUser,
      message: 'Login successful'
    });
  } else {
    console.log('✗ Login failed - credentials do not match');
    res.status(401).json({
      success: false,
      message: 'Invalid credentials'
    });
  }
});

// Verify token route
router.get('/verify-token', (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  
  if (token && token.startsWith('mock-jwt-token-')) {
    res.json({
      success: true,
      message: 'Token is valid'
    });
  } else {
    res.status(401).json({
      success: false,
      message: 'Invalid or missing token'
    });
  }
});

// Profile route
router.get('/profile', authenticateToken, (req, res) => {
  res.json({
    success: true,
    data: {
      user_id: '1',
      email: 'charles@gousis.com',
      full_name: 'Admin User',
      role: 'admin',
      status: 'active'
    },
    message: 'Profile retrieved successfully'
  });
});

// Logout route
router.post('/logout', (req, res) => {
  res.json({
    success: true,
    message: 'Logout successful'
  });
});

export default router;