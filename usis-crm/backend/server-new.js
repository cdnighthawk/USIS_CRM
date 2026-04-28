import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Import routes
import authRoutes from './routes/auth.js';
import projectRoutes from './routes/projects.js';
import communicationRoutes from './routes/communications.js';
import estimateRoutes from './routes/estimates.js';
import materialRoutes from './routes/materials.js';
import submittalRoutes from './routes/submittals.js';
import analyticsRoutes from './routes/analytics.js';
import userRoutes from './routes/users.js';
import rfiRoutes from './routes/rfis.js';
import specificationRoutes from './routes/specifications.js';
import bcSettingsRoutes from './routes/bcSettings.js';
import bcIntegrationRoutes from './routes/bcIntegration.js';
import jobCostCodesRoutes from './routes/jobCostCodes.js';
import invoiceRoutes from './routes/invoices.js';
import safetyDataRoutes from './routes/safetyData.js';
// Estimating System Routes
import csiCodesRoutes from './routes/csiCodes.js';
import estimatesEnhancedRoutes from './routes/estimatesEnhanced.js';
import takeoffsRoutes from './routes/takeoffs.js';

// Import middleware
import { authenticateToken } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';

// ES6 module path resolution
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
      frameSrc: ["'self'", "http://localhost:3000"],
    },
  },
}));

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));

// Body parsing middleware
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Logging middleware
app.use(morgan('combined'));

// Debug middleware to log all requests
app.use((req, res, next) => {
  if (req.path.includes('/auth')) {
    console.log(`\n[${new Date().toISOString()}] ${req.method} ${req.path}`);
    console.log('Content-Type:', req.headers['content-type']);
    console.log('Body:', req.body);
  }
  next();
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development',
  });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/projects', authenticateToken, projectRoutes);
app.use('/api/communications', authenticateToken, communicationRoutes);
app.use('/api/estimates', authenticateToken, estimateRoutes);
app.use('/api/materials', authenticateToken, materialRoutes);
app.use('/api/submittals', authenticateToken, submittalRoutes);
app.use('/api/analytics', authenticateToken, analyticsRoutes);
app.use('/api/users', authenticateToken, userRoutes);
app.use('/api/rfis', authenticateToken, rfiRoutes);
app.use('/api/specifications', authenticateToken, specificationRoutes);
app.use('/api/bc-settings', authenticateToken, bcSettingsRoutes);
app.use('/api/bc-integration', bcIntegrationRoutes);
app.use('/api/job-cost-codes', authenticateToken, jobCostCodesRoutes);
// Project tracking endpoints (nested under projects)
app.use('/api/projects/:projectId/submittals', authenticateToken, submittalRoutes);
app.use('/api/projects/:projectId/rfis', authenticateToken, rfiRoutes);
app.use('/api/projects/:projectId/invoices', authenticateToken, invoiceRoutes);
app.use('/api/projects/:projectId/safety-data', authenticateToken, safetyDataRoutes);
// Enhanced Estimating System API Routes
app.use('/api/csi-codes', authenticateToken, csiCodesRoutes);
app.use('/api/estimates-enhanced', authenticateToken, estimatesEnhancedRoutes);
app.use('/api/takeoffs', authenticateToken, takeoffsRoutes);

// Serve static files for development
app.use(express.static(path.join(__dirname, 'public')));

// Test page route
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public/index.html'));
});

// Serve static files in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../frontend/dist')));
  
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../frontend/dist/index.html'));
  });
}

// Error handling middleware (must be last)
app.use(errorHandler);

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
    path: req.originalUrl,
  });
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  server.close(() => {
    console.log('Process terminated');
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT received. Shutting down gracefully...');
  server.close(() => {
    console.log('Process terminated');
  });
});

const server = app.listen(PORT, () => {
  console.log(`🚀 USIS Construction CRM Server running on port ${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/health`);
  console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
});

export default app;
