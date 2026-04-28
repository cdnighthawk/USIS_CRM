import jwt from 'jsonwebtoken';
import { query } from '../config/database.js';

export const authenticateToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Access token required',
    });
  }

  try {
    // Handle mock tokens for development
    if (token.startsWith('mock-jwt-token-')) {
      console.log('Using mock authentication for development');
      req.user = {
        id: 1,
        username: 'admin@usis.com',
        email: 'admin@usis.com',
        firstName: 'Admin',
        lastName: 'User',
        role: 'admin',
        status: 'active',
      };
      return next();
    }

    // Try to verify as JWT token
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'usis-crm-secret-key');
    
    try {
      // Verify user still exists and is active
      const userResult = await query(
        'SELECT id, username, email, first_name, last_name, role, status FROM users WHERE id = $1 AND status = $2',
        [decoded.userId, 'active']
      );

      if (userResult.rows.length === 0) {
        return res.status(401).json({
          success: false,
          message: 'Invalid token or user not found',
        });
      }

      // Add user info to request object
      req.user = {
        id: userResult.rows[0].id,
        username: userResult.rows[0].username,
        email: userResult.rows[0].email,
        firstName: userResult.rows[0].first_name,
        lastName: userResult.rows[0].last_name,
        role: userResult.rows[0].role,
        status: userResult.rows[0].status,
      };
    } catch (dbError) {
      // Database not available, use decoded token info for mock auth
      console.log('Database not available, using mock auth for token verification');
      req.user = {
        id: decoded.userId,
        username: decoded.username,
        email: decoded.username,
        firstName: 'Mock',
        lastName: 'User',
        role: decoded.role || 'admin',
        status: 'active',
      };
    }

    next();
  } catch (error) {
    console.error('Authentication error:', error);
    return res.status(403).json({
      success: false,
      message: 'Invalid or expired token',
    });
  }
};

export const requireRole = (roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Insufficient permissions',
      });
    }

    next();
  };
};

export const requireAdmin = requireRole(['admin']);
export const requireManagerOrAdmin = requireRole(['manager', 'admin']);
