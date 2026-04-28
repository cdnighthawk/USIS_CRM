import express from 'express';
import { query } from '../config/database.js';

const router = express.Router();

// Get all job cost codes
router.get('/', async (req, res) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit) : 100;
    const offset = req.query.offset ? parseInt(req.query.offset) : 0;
    
    const result = await query(
      'SELECT id, code, title, division, description FROM csi_cost_codes ORDER BY code LIMIT $1 OFFSET $2',
      [limit, offset]
    );
    
    const countResult = await query('SELECT COUNT(*) FROM csi_cost_codes');
    
    res.json({
      success: true,
      data: result.rows,
      total: parseInt(countResult.rows[0].count)
    });
  } catch (error) {
    console.error('Error fetching job cost codes:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching job cost codes',
      error: error.message
    });
  }
});

// Get single job cost code
router.get('/:id', async (req, res) => {
  try {
    const result = await query(
      'SELECT id, code, title, division, description FROM csi_cost_codes WHERE id = $1',
      [req.params.id]
    );
    
    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Job cost code not found'
      });
    }
    
    res.json({
      success: true,
      data: result.rows[0]
    });
  } catch (error) {
    console.error('Error fetching job cost code:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching job cost code',
      error: error.message
    });
  }
});

export default router;
