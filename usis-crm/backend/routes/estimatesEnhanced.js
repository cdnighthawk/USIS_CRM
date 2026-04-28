import express from 'express';
import { query } from '../config/database.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

async function buildEstimateNumber(projectId) {
  if (projectId === null || projectId === undefined || projectId === '') {
    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `EST-${stamp}-${suffix}`;
  }

  const result = await query(
    `SELECT COALESCE(MAX(id), 0) + 1 AS next_no
     FROM estimates
     WHERE project_id = $1`,
    [projectId]
  );

  const nextNo = Number(result.rows?.[0]?.next_no || 1);
  return String(nextNo).padStart(3, '0');
}

// =====================================================
// ENHANCED ESTIMATES ROUTES
// =====================================================

// Get all estimates with filtering and search
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 20, 
      search = '', 
      status = '',
      project_id = '',
      created_by = ''
    } = req.query;
    
    const offset = (page - 1) * limit;
    let whereConditions = ['1=1']; // Base condition
    let queryParams = [];
    let paramIndex = 1;
    
    // Build WHERE conditions
    if (search) {
      whereConditions.push(`(
        e.name ILIKE $${paramIndex} OR 
        e.estimate_number ILIKE $${paramIndex} OR
        e.description ILIKE $${paramIndex} OR
        p.name ILIKE $${paramIndex}
      )`);
      queryParams.push(`%${search}%`);
      paramIndex++;
    }
    
    if (status) {
      whereConditions.push(`e.status = $${paramIndex++}`);
      queryParams.push(status);
    }
    
    if (project_id) {
      whereConditions.push(`e.project_id = $${paramIndex++}`);
      queryParams.push(project_id);
    }
    
    if (created_by) {
      whereConditions.push(`e.created_by = $${paramIndex++}`);
      queryParams.push(created_by);
    }
    
    const whereClause = 'WHERE ' + whereConditions.join(' AND ');
    
    // Get total count
    const countResult = await query(
      `SELECT COUNT(*) FROM estimates e
       LEFT JOIN projects p ON e.project_id = p.project_id
       ${whereClause}`,
      queryParams
    );
    
    // Get paginated results with summary data
    const dataResult = await query(
      `SELECT 
        e.id, e.estimate_number, e.name, e.description, e.status,
        e.total_cost, e.total_sell, e.markup_percentage, e.markup_amount,
        e.created_at, e.updated_at, e.approved_at,
        p.name as project_name, p.project_id,
        CONCAT(u1.first_name, ' ', u1.last_name) as created_by_name,
        CONCAT(u2.first_name, ' ', u2.last_name) as approved_by_name,
        COUNT(ei.id) as line_item_count
       FROM estimates e
       LEFT JOIN projects p ON e.project_id = p.project_id
       LEFT JOIN users u1 ON e.created_by = u1.id
       LEFT JOIN users u2 ON e.approved_by = u2.id
       LEFT JOIN estimate_items ei ON e.id = ei.estimate_id
       ${whereClause}
       GROUP BY e.id, e.estimate_number, e.name, e.description, e.status,
                e.total_cost, e.total_sell, e.markup_percentage, e.markup_amount,
                e.created_at, e.updated_at, e.approved_at,
                p.name, p.project_id, u1.first_name, u1.last_name, u2.first_name, u2.last_name
       ORDER BY e.updated_at DESC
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
    console.error('Error fetching estimates:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch estimates',
      error: error.message
    });
  }
});

// Get estimate summary analytics
router.get('/analytics', authenticateToken, async (req, res) => {
  try {
    // Get status distribution
    const statusResult = await query(
      `SELECT status, COUNT(*) as count, SUM(total_sell) as total_value
       FROM estimates
       GROUP BY status
       ORDER BY status`
    );
    
    // Get division breakdown for all estimates
    const divisionResult = await query(
      `SELECT 
        c.division,
        COUNT(ei.id) as item_count,
        SUM(ei.total_sell) as total_value
       FROM estimate_items ei
       JOIN csi_cost_codes c ON ei.csi_code_id = c.id
       GROUP BY c.division
       ORDER BY total_value DESC
       LIMIT 10`
    );
    
    // Get monthly trends
    const trendsResult = await query(
      `SELECT 
        DATE_TRUNC('month', created_at) as month,
        COUNT(*) as estimate_count,
        SUM(total_sell) as total_value
       FROM estimates
       WHERE created_at >= NOW() - INTERVAL '12 months'
       GROUP BY DATE_TRUNC('month', created_at)
       ORDER BY month`
    );
    
    res.json({
      success: true,
      data: {
        status_distribution: statusResult.rows,
        division_breakdown: divisionResult.rows,
        monthly_trends: trendsResult.rows
      }
    });
    
  } catch (error) {
    console.error('Error fetching estimate analytics:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch estimate analytics',
      error: error.message
    });
  }
});

// Get single estimate with line items
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    
    // Get estimate header
    const estimateResult = await query(
      `SELECT 
        e.*,
        p.name as project_name,
        CONCAT(u1.first_name, ' ', u1.last_name) as created_by_name,
        CONCAT(u2.first_name, ' ', u2.last_name) as approved_by_name
       FROM estimates e
       LEFT JOIN projects p ON e.project_id = p.project_id
       LEFT JOIN users u1 ON e.created_by = u1.id
       LEFT JOIN users u2 ON e.approved_by = u2.id
       WHERE e.id = $1`,
      [id]
    );
    
    if (estimateResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Estimate not found'
      });
    }
    
    // Get estimate items
    const itemsResult = await query(
      `SELECT 
        ei.*,
        c.code as csi_code,
        c.title as csi_title,
        c.division as csi_division
       FROM estimate_items ei
       JOIN csi_cost_codes c ON ei.csi_code_id = c.id
       WHERE ei.estimate_id = $1
       ORDER BY ei.line_number`,
      [id]
    );
    
    // Get attachments
    const attachmentsResult = await query(
      `SELECT id, file_name, file_path, file_type, description, uploaded_at,
              CONCAT(u.first_name, ' ', u.last_name) as uploaded_by_name
       FROM estimate_attachments ea
       LEFT JOIN users u ON ea.uploaded_by = u.id
       WHERE ea.estimate_id = $1
       ORDER BY ea.uploaded_at`,
      [id]
    );
    
    const estimate = estimateResult.rows[0];
    estimate.items = itemsResult.rows;
    estimate.attachments = attachmentsResult.rows;
    
    res.json({
      success: true,
      data: estimate
    });
    
  } catch (error) {
    console.error('Error fetching estimate:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch estimate',
      error: error.message
    });
  }
});

// Create new estimate
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { 
      name, 
      description, 
      project_id, 
      lead_id,
      estimate_number,
      markup_percentage = 0,
      markup_amount = 0,
      items = []
    } = req.body;
    
    // Validation
    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'Estimate name is required'
      });
    }
    
    // Check if user has permission for this project
    if (project_id) {
      const projectCheck = await query(
        'SELECT project_id FROM projects WHERE project_id = $1',
        [project_id]
      );
      
      if (projectCheck.rows.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Project not found'
        });
      }
    }
    
    // Begin transaction
    await query('BEGIN');
    
    try {
      // Create estimate
      const estimateNumber = estimate_number || (project_id ? await buildEstimateNumber(project_id) : null);
      const estimateResult = await query(
        `INSERT INTO estimates (name, estimate_number, description, project_id, lead_id, markup_percentage, markup_amount, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [name, estimateNumber, description, project_id, lead_id, markup_percentage, markup_amount, req.user.userId]
      );
      
      const estimate = estimateResult.rows[0];
      
      // Add line items if provided
      if (items.length > 0) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          await query(
            `INSERT INTO estimate_items (
              estimate_id, csi_code_id, line_number, description, quantity, 
              unit, cost_rate, sell_rate, waste_percentage, wbs_code, phase, location, notes
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
            [
              estimate.id, item.csi_code_id, i + 1, item.description, item.quantity,
              item.unit, item.cost_rate, item.sell_rate, item.waste_percentage || 0,
              item.wbs_code, item.phase, item.location, item.notes
            ]
          );
        }
      }
      
      await query('COMMIT');
      
      // Return created estimate with items
      const createdEstimate = await query(
        `SELECT e.*, p.name as project_name
         FROM estimates e
         LEFT JOIN projects p ON e.project_id = p.project_id
         WHERE e.id = $1`,
        [estimate.id]
      );
      
      res.status(201).json({
        success: true,
        data: createdEstimate.rows[0],
        message: 'Estimate created successfully'
      });
      
    } catch (error) {
      await query('ROLLBACK');
      throw error;
    }
    
  } catch (error) {
    console.error('Error creating estimate:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create estimate',
      error: error.message
    });
  }
});

// Update estimate
router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { 
      name, 
      description, 
      status,
      markup_percentage,
      markup_amount,
      items = null
    } = req.body;
    
    // Check if estimate exists and user has permission
    const existingResult = await query(
      'SELECT created_by FROM estimates WHERE id = $1',
      [id]
    );
    
    if (existingResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Estimate not found'
      });
    }
    
    // Check permissions (creator or admin can edit)
    if (existingResult.rows[0].created_by !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Permission denied'
      });
    }
    
    // Begin transaction
    await query('BEGIN');
    
    try {
      // Update estimate header
      const updateResult = await query(
        `UPDATE estimates 
         SET name = COALESCE($1, name),
             description = COALESCE($2, description),
             status = COALESCE($3, status),
             markup_percentage = COALESCE($4, markup_percentage),
             markup_amount = COALESCE($5, markup_amount),
             updated_at = NOW()
         WHERE id = $6
         RETURNING *`,
        [name, description, status, markup_percentage, markup_amount, id]
      );
      
      // Update items if provided
      if (items !== null) {
        // Delete existing items
        await query('DELETE FROM estimate_items WHERE estimate_id = $1', [id]);
        
        // Insert new items
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          await query(
            `INSERT INTO estimate_items (
              estimate_id, csi_code_id, line_number, description, quantity, 
              unit, cost_rate, sell_rate, waste_percentage, wbs_code, phase, location, notes
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
            [
              id, item.csi_code_id, i + 1, item.description, item.quantity,
              item.unit, item.cost_rate, item.sell_rate, item.waste_percentage || 0,
              item.wbs_code, item.phase, item.location, item.notes
            ]
          );
        }
      }
      
      await query('COMMIT');
      
      res.json({
        success: true,
        data: updateResult.rows[0],
        message: 'Estimate updated successfully'
      });
      
    } catch (error) {
      await query('ROLLBACK');
      throw error;
    }
    
  } catch (error) {
    console.error('Error updating estimate:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update estimate',
      error: error.message
    });
  }
});

// Delete estimate
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    
    // Check permissions
    const existingResult = await query(
      'SELECT created_by FROM estimates WHERE id = $1',
      [id]
    );
    
    if (existingResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Estimate not found'
      });
    }
    
    if (existingResult.rows[0].created_by !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Permission denied'
      });
    }
    
    // Delete estimate (cascade will handle items)
    await query('DELETE FROM estimates WHERE id = $1', [id]);
    
    res.json({
      success: true,
      message: 'Estimate deleted successfully'
    });
    
  } catch (error) {
    console.error('Error deleting estimate:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete estimate',
      error: error.message
    });
  }
});

// Copy estimate from template or existing estimate
router.post('/:id/copy', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, project_id, lead_id } = req.body;
    
    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'New estimate name is required'
      });
    }
    
    // Get source estimate
    const sourceResult = await query(
      `SELECT e.*, ei.csi_code_id, ei.description as item_description,
              ei.quantity, ei.unit, ei.cost_rate, ei.sell_rate, ei.waste_percentage,
              ei.wbs_code, ei.phase, ei.location, ei.notes
       FROM estimates e
       LEFT JOIN estimate_items ei ON e.id = ei.estimate_id
       WHERE e.id = $1
       ORDER BY ei.line_number`,
      [id]
    );
    
    if (sourceResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Source estimate not found'
      });
    }
    
    // Begin transaction
    await query('BEGIN');
    
    try {
      const sourceEstimate = sourceResult.rows[0];
      const targetProjectId = project_id || sourceEstimate.project_id;
      const estimateNumber = targetProjectId ? await buildEstimateNumber(targetProjectId) : null;
      
      // Create new estimate
      const newEstimateResult = await query(
        `INSERT INTO estimates (name, estimate_number, description, project_id, lead_id, markup_percentage, markup_amount, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          name, 
          estimateNumber,
          description || sourceEstimate.description, 
          project_id || sourceEstimate.project_id,
          lead_id || sourceEstimate.lead_id,
          sourceEstimate.markup_percentage,
          sourceEstimate.markup_amount,
          req.user.userId
        ]
      );
      
      const newEstimate = newEstimateResult.rows[0];
      
      // Copy line items
      let lineNumber = 1;
      for (const row of sourceResult.rows) {
        if (row.csi_code_id) {
          await query(
            `INSERT INTO estimate_items (
              estimate_id, csi_code_id, line_number, description, quantity,
              unit, cost_rate, sell_rate, waste_percentage, wbs_code, phase, location, notes
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
            [
              newEstimate.id, row.csi_code_id, lineNumber, row.item_description,
              row.quantity, row.unit, row.cost_rate, row.sell_rate, row.waste_percentage,
              row.wbs_code, row.phase, row.location, row.notes
            ]
          );
          lineNumber++;
        }
      }
      
      await query('COMMIT');
      
      res.status(201).json({
        success: true,
        data: newEstimate,
        message: 'Estimate copied successfully'
      });
      
    } catch (error) {
      await query('ROLLBACK');
      throw error;
    }
    
  } catch (error) {
    console.error('Error copying estimate:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to copy estimate',
      error: error.message
    });
  }
});

export default router;
