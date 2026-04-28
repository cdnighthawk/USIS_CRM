import express from 'express';
import { query } from '../config/database.js';

const router = express.Router();

// Get dashboard metrics
router.get('/dashboard', async (req, res) => {
  try {
    // Get key metrics from existing tables only
    const [
      projectsResult,
      activeProjectsResult,
      leadsResult,
      estimatesResult,
    ] = await Promise.all([
      query('SELECT COUNT(*) as total FROM projects'),
      query("SELECT COUNT(*) as active FROM projects WHERE active_construction = true"),
      query("SELECT COUNT(*) as leads FROM projects WHERE (UPPER(submission_state) = 'UNDECIDED' OR submission_state IS NULL) AND is_archived = false"),
      query("SELECT COUNT(*) as estimates FROM projects WHERE UPPER(submission_state) = 'WILL BID' AND is_archived = false"),
    ]);

    const metrics = {
      totalProjects: parseInt(projectsResult.rows[0].total),
      activeProjects: parseInt(activeProjectsResult.rows[0].active),
      pendingEstimates: parseInt(estimatesResult.rows[0].estimates),
      totalLeads: parseInt(leadsResult.rows[0].leads),
      totalRevenue: 0, // TODO: Add revenue tracking
      monthlyRevenue: 0, // TODO: Calculate monthly revenue
      teamEfficiency: 94, // TODO: Calculate team efficiency
      projectsThisMonth: 3, // TODO: Calculate projects this month
      completedProjects: 0, // TODO: Calculate completed projects
    };

    res.json({
      success: true,
      data: metrics,
    });
  } catch (error) {
    console.error('Dashboard metrics error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve dashboard metrics',
    });
  }
});

// Get project analytics
router.get('/projects', async (req, res) => {
  try {
    const { timeRange = '30d' } = req.query;
    
    // Mock data for now
    res.json({
      success: true,
      data: {
        chartData: [
          { name: 'Jan', projects: 4, revenue: 240000 },
          { name: 'Feb', projects: 3, revenue: 180000 },
          { name: 'Mar', projects: 6, revenue: 420000 },
          { name: 'Apr', projects: 8, revenue: 560000 },
          { name: 'May', projects: 5, revenue: 350000 },
          { name: 'Jun', projects: 7, revenue: 490000 },
        ],
      },
    });
  } catch (error) {
    console.error('Project analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve project analytics',
    });
  }
});

export default router;
