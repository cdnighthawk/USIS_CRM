import express from 'express';
import { query } from '../config/database.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

// =====================================================
// CSI COST CODES ROUTES
// =====================================================

// Get all CSI cost codes with pagination and search
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 50, 
      search = '', 
      division = '',
      active_only = 'true'
    } = req.query;
    
    const offset = (page - 1) * limit;
    let whereConditions = [];
    let queryParams = [];
    let paramIndex = 1;
    
    // Build WHERE conditions
    if (active_only === 'true') {
      whereConditions.push(`is_active = $${paramIndex++}`);
      queryParams.push(true);
    }
    
    if (search) {
      whereConditions.push(`(
        code ILIKE $${paramIndex} OR 
        title ILIKE $${paramIndex} OR 
        description ILIKE $${paramIndex}
      )`);
      queryParams.push(`%${search}%`);
      paramIndex++;
    }
    
    if (division) {
      whereConditions.push(`division = $${paramIndex++}`);
      queryParams.push(division);
    }
    
    const whereClause = whereConditions.length > 0 
      ? 'WHERE ' + whereConditions.join(' AND ')
      : '';
    
    // Get total count
    const countResult = await query(
      `SELECT COUNT(*) FROM csi_cost_codes ${whereClause}`,
      queryParams
    );
    
    // Get paginated results
    const dataResult = await query(
      `SELECT id, code, division, title, description, notes, is_active, created_at, updated_at
       FROM csi_cost_codes 
       ${whereClause}
       ORDER BY code
       LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
      [...queryParams, limit, offset]
    );
    
    res.json({
      success: true,
      data: dataResult.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(countResult.rows[0].count),
        pages: Math.ceil(countResult.rows[0].count / limit)
      }
    });
    
  } catch (error) {
    console.error('Error fetching CSI codes:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch CSI codes',
      error: error.message
    });
  }
});

// Get CSI divisions for dropdown
router.get('/divisions', authenticateToken, async (req, res) => {
  try {
    const result = await query(
      `SELECT DISTINCT division 
       FROM csi_cost_codes 
       WHERE is_active = true
       ORDER BY division`
    );
    
    res.json({
      success: true,
      data: result.rows.map(row => row.division)
    });
    
  } catch (error) {
    console.error('Error fetching CSI divisions:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch CSI divisions',
      error: error.message
    });
  }
});

// Get single CSI code
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    
    const result = await query(
      `SELECT id, code, division, title, description, notes, is_active, created_at, updated_at
       FROM csi_cost_codes 
       WHERE id = $1`,
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'CSI code not found'
      });
    }
    
    res.json({
      success: true,
      data: result.rows[0]
    });
    
  } catch (error) {
    console.error('Error fetching CSI code:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch CSI code',
      error: error.message
    });
  }
});

// Create new CSI code (admin only)
router.post('/', authenticateToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }
    
    const { code, division, title, description, notes } = req.body;
    
    // Validation
    if (!code || !division || !title) {
      return res.status(400).json({
        success: false,
        message: 'Code, division, and title are required'
      });
    }
    
    // Check if code already exists
    const existingResult = await query(
      'SELECT id FROM csi_cost_codes WHERE code = $1',
      [code]
    );
    
    if (existingResult.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'CSI code already exists'
      });
    }
    
    const result = await query(
      `INSERT INTO csi_cost_codes (code, division, title, description, notes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, code, division, title, description, notes, is_active, created_at`,
      [code, division, title, description, notes]
    );
    
    res.status(201).json({
      success: true,
      data: result.rows[0],
      message: 'CSI code created successfully'
    });
    
  } catch (error) {
    console.error('Error creating CSI code:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create CSI code',
      error: error.message
    });
  }
});

// Update CSI code (admin only)
router.put('/:id', authenticateToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }
    
    const { id } = req.params;
    const { code, division, title, description, notes, is_active } = req.body;
    
    const result = await query(
      `UPDATE csi_cost_codes 
       SET code = COALESCE($1, code),
           division = COALESCE($2, division),
           title = COALESCE($3, title),
           description = COALESCE($4, description),
           notes = COALESCE($5, notes),
           is_active = COALESCE($6, is_active),
           updated_at = NOW()
       WHERE id = $7
       RETURNING id, code, division, title, description, notes, is_active, updated_at`,
      [code, division, title, description, notes, is_active, id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'CSI code not found'
      });
    }
    
    res.json({
      success: true,
      data: result.rows[0],
      message: 'CSI code updated successfully'
    });
    
  } catch (error) {
    console.error('Error updating CSI code:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update CSI code',
      error: error.message
    });
  }
});

// Delete CSI code (admin only)
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }
    
    const { id } = req.params;
    
    // Check if code is being used in estimates
    const usageResult = await query(
      `SELECT COUNT(*) FROM estimate_items WHERE csi_code_id = $1`,
      [id]
    );
    
    if (parseInt(usageResult.rows[0].count) > 0) {
      return res.status(409).json({
        success: false,
        message: 'Cannot delete CSI code - it is being used in estimates'
      });
    }
    
    const result = await query(
      'DELETE FROM csi_cost_codes WHERE id = $1 RETURNING id',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'CSI code not found'
      });
    }
    
    res.json({
      success: true,
      message: 'CSI code deleted successfully'
    });
    
  } catch (error) {
    console.error('Error deleting CSI code:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete CSI code',
      error: error.message
    });
  }
});

// Import CSI codes from CSV (admin only)
router.post('/import', authenticateToken, async (req, res) => {
  try {
    // Check if user is admin
    if (req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required'
      });
    }
    
    const { codes, replace_existing = false } = req.body;
    
    if (!codes || !Array.isArray(codes)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid codes data - expected array'
      });
    }
    
    let imported = 0;
    let skipped = 0;
    let errors = [];
    
    for (const codeData of codes) {
      try {
        const { code, division, title, description, notes } = codeData;
        
        if (!code || !division || !title) {
          errors.push(`Invalid data for code ${code}: missing required fields`);
          continue;
        }
        
        // Check if exists
        const existingResult = await query(
          'SELECT id FROM csi_cost_codes WHERE code = $1',
          [code]
        );
        
        if (existingResult.rows.length > 0) {
          if (replace_existing) {
            await query(
              `UPDATE csi_cost_codes 
               SET division = $1, title = $2, description = $3, notes = $4, updated_at = NOW()
               WHERE code = $5`,
              [division, title, description, notes, code]
            );
            imported++;
          } else {
            skipped++;
          }
        } else {
          await query(
            `INSERT INTO csi_cost_codes (code, division, title, description, notes)
             VALUES ($1, $2, $3, $4, $5)`,
            [code, division, title, description, notes]
          );
          imported++;
        }
        
      } catch (error) {
        errors.push(`Error processing code ${codeData.code}: ${error.message}`);
      }
    }
    
    res.json({
      success: true,
      message: 'Import completed',
      summary: {
        total: codes.length,
        imported,
        skipped,
        errors: errors.length
      },
      errors
    });
    
  } catch (error) {
    console.error('Error importing CSI codes:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to import CSI codes',
      error: error.message
    });
  }
});

export default router;
