import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import { query } from '../config/database.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

// ES6 module path resolution
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Create uploads directory for takeoff drawings
const takeoffUploadsDir = path.join(__dirname, '../uploads/takeoffs');
const ensureTakeoffUploadsDir = async () => {
  try {
    await fs.access(takeoffUploadsDir);
  } catch {
    await fs.mkdir(takeoffUploadsDir, { recursive: true });
  }
};

// Multer configuration for drawing uploads
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    await ensureTakeoffUploadsDir();
    cb(null, takeoffUploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'takeoff-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB limit
  },
  fileFilter: (req, file, cb) => {
    // Accept PDF and image files
    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/tiff'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only PDF and image files are allowed.'));
    }
  }
});

// =====================================================
// DIGITAL TAKEOFF ROUTES
// =====================================================

// Get all takeoffs with filtering
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 20, 
      project_id = '', 
      estimate_id = '',
      search = ''
    } = req.query;
    
    const offset = (page - 1) * limit;
    let whereConditions = ['1=1'];
    let queryParams = [];
    let paramIndex = 1;
    
    if (project_id) {
      whereConditions.push(`t.project_id = $${paramIndex++}`);
      queryParams.push(project_id);
    }
    
    if (estimate_id) {
      whereConditions.push(`t.estimate_id = $${paramIndex++}`);
      queryParams.push(estimate_id);
    }
    
    if (search) {
      whereConditions.push(`(t.name ILIKE $${paramIndex} OR p.name ILIKE $${paramIndex})`);
      queryParams.push(`%${search}%`);
      paramIndex++;
    }
    
    const whereClause = 'WHERE ' + whereConditions.join(' AND ');
    
    // Get total count
    const countResult = await query(
      `SELECT COUNT(*) FROM takeoffs t
       LEFT JOIN projects p ON t.project_id = p.project_id
       ${whereClause}`,
      queryParams
    );
    
    // Get paginated results
    const dataResult = await query(
      `SELECT 
        t.id, t.name, t.scale_factor, t.scale_unit, t.created_at, t.updated_at,
        p.name as project_name,
        e.name as estimate_name, e.estimate_number,
        CONCAT(u.first_name, ' ', u.last_name) as created_by_name,
        ea.file_name as drawing_file_name,
        COUNT(ti.id) as item_count,
        SUM(CASE WHEN ti.measurement_type = 'area' THEN ti.quantity ELSE 0 END) as total_area,
        SUM(CASE WHEN ti.measurement_type = 'length' THEN ti.quantity ELSE 0 END) as total_length,
        SUM(CASE WHEN ti.measurement_type = 'count' THEN ti.quantity ELSE 0 END) as total_count
       FROM takeoffs t
       LEFT JOIN projects p ON t.project_id = p.project_id
       LEFT JOIN estimates e ON t.estimate_id = e.id
       LEFT JOIN users u ON t.created_by = u.id
       LEFT JOIN estimate_attachments ea ON t.drawing_file_id = ea.id
       LEFT JOIN takeoff_items ti ON t.id = ti.takeoff_id
       ${whereClause}
       GROUP BY t.id, t.name, t.scale_factor, t.scale_unit, t.created_at, t.updated_at,
                p.name, e.name, e.estimate_number, u.first_name, u.last_name, ea.file_name
       ORDER BY t.updated_at DESC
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
    console.error('Error fetching takeoffs:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch takeoffs',
      error: error.message
    });
  }
});

// Get single takeoff with items
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    
    // Get takeoff header
    const takeoffResult = await query(
      `SELECT 
        t.*,
        p.name as project_name,
        e.name as estimate_name, e.estimate_number,
        CONCAT(u.first_name, ' ', u.last_name) as created_by_name,
        ea.file_name, ea.file_path, ea.file_type
       FROM takeoffs t
       LEFT JOIN projects p ON t.project_id = p.project_id
       LEFT JOIN estimates e ON t.estimate_id = e.id
       LEFT JOIN users u ON t.created_by = u.id
       LEFT JOIN estimate_attachments ea ON t.drawing_file_id = ea.id
       WHERE t.id = $1`,
      [id]
    );
    
    if (takeoffResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Takeoff not found'
      });
    }
    
    // Get takeoff items
    const itemsResult = await query(
      `SELECT 
        ti.*,
        c.code as csi_code,
        c.title as csi_title,
        c.division as csi_division
       FROM takeoff_items ti
       JOIN csi_cost_codes c ON ti.csi_code_id = c.id
       WHERE ti.takeoff_id = $1
       ORDER BY ti.created_at`,
      [id]
    );
    
    const takeoff = takeoffResult.rows[0];
    takeoff.items = itemsResult.rows;
    
    res.json({
      success: true,
      data: takeoff
    });
    
  } catch (error) {
    console.error('Error fetching takeoff:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch takeoff',
      error: error.message
    });
  }
});

// Create new takeoff
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { 
      name, 
      project_id, 
      estimate_id,
      scale_factor = 1.0,
      scale_unit = 'feet'
    } = req.body;
    
    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'Takeoff name is required'
      });
    }
    
    // Verify project/estimate exists if provided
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
    
    if (estimate_id) {
      const estimateCheck = await query(
        'SELECT id FROM estimates WHERE id = $1',
        [estimate_id]
      );
      if (estimateCheck.rows.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Estimate not found'
        });
      }
    }
    
    const result = await query(
      `INSERT INTO takeoffs (name, project_id, estimate_id, scale_factor, scale_unit, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [name, project_id, estimate_id, scale_factor, scale_unit, req.user.userId]
    );
    
    res.status(201).json({
      success: true,
      data: result.rows[0],
      message: 'Takeoff created successfully'
    });
    
  } catch (error) {
    console.error('Error creating takeoff:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create takeoff',
      error: error.message
    });
  }
});

// Upload drawing for takeoff
router.post('/:id/upload-drawing', authenticateToken, upload.single('drawing'), async (req, res) => {
  try {
    const { id } = req.params;
    
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No drawing file provided'
      });
    }
    
    // Check if takeoff exists and user has permission
    const takeoffResult = await query(
      'SELECT created_by FROM takeoffs WHERE id = $1',
      [id]
    );
    
    if (takeoffResult.rows.length === 0) {
      // Clean up uploaded file
      await fs.unlink(req.file.path);
      return res.status(404).json({
        success: false,
        message: 'Takeoff not found'
      });
    }
    
    if (takeoffResult.rows[0].created_by !== req.user.userId && req.user.role !== 'admin') {
      await fs.unlink(req.file.path);
      return res.status(403).json({
        success: false,
        message: 'Permission denied'
      });
    }
    
    // Begin transaction
    await query('BEGIN');
    
    try {
      // Create attachment record
      const attachmentResult = await query(
        `INSERT INTO estimate_attachments (file_name, file_path, file_size, file_type, description, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [
          req.file.originalname,
          req.file.path,
          req.file.size,
          req.file.mimetype,
          'Takeoff drawing',
          req.user.userId
        ]
      );
      
      // Update takeoff with drawing file reference
      await query(
        'UPDATE takeoffs SET drawing_file_id = $1, updated_at = NOW() WHERE id = $2',
        [attachmentResult.rows[0].id, id]
      );
      
      await query('COMMIT');
      
      res.json({
        success: true,
        data: {
          file_id: attachmentResult.rows[0].id,
          file_name: req.file.originalname,
          file_size: req.file.size,
          file_type: req.file.mimetype
        },
        message: 'Drawing uploaded successfully'
      });
      
    } catch (error) {
      await query('ROLLBACK');
      await fs.unlink(req.file.path);
      throw error;
    }
    
  } catch (error) {
    console.error('Error uploading drawing:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to upload drawing',
      error: error.message
    });
  }
});

// Update takeoff annotations
router.put('/:id/annotations', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { annotations, scale_factor, scale_unit } = req.body;
    
    // Check permissions
    const takeoffResult = await query(
      'SELECT created_by FROM takeoffs WHERE id = $1',
      [id]
    );
    
    if (takeoffResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Takeoff not found'
      });
    }
    
    if (takeoffResult.rows[0].created_by !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Permission denied'
      });
    }
    
    const result = await query(
      `UPDATE takeoffs 
       SET annotations = $1,
           scale_factor = COALESCE($2, scale_factor),
           scale_unit = COALESCE($3, scale_unit),
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [JSON.stringify(annotations), scale_factor, scale_unit, id]
    );
    
    res.json({
      success: true,
      data: result.rows[0],
      message: 'Annotations updated successfully'
    });
    
  } catch (error) {
    console.error('Error updating annotations:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update annotations',
      error: error.message
    });
  }
});

// Add takeoff item
router.post('/:id/items', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { 
      csi_code_id, 
      measurement_type, 
      quantity, 
      unit, 
      annotation_id, 
      description, 
      notes 
    } = req.body;
    
    // Validation
    if (!csi_code_id || !measurement_type || !quantity || !unit) {
      return res.status(400).json({
        success: false,
        message: 'CSI code, measurement type, quantity, and unit are required'
      });
    }
    
    // Check if takeoff exists and user has permission
    const takeoffResult = await query(
      'SELECT created_by FROM takeoffs WHERE id = $1',
      [id]
    );
    
    if (takeoffResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Takeoff not found'
      });
    }
    
    if (takeoffResult.rows[0].created_by !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Permission denied'
      });
    }
    
    // Verify CSI code exists
    const csiResult = await query(
      'SELECT id FROM csi_cost_codes WHERE id = $1 AND is_active = true',
      [csi_code_id]
    );
    
    if (csiResult.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or inactive CSI code'
      });
    }
    
    const result = await query(
      `INSERT INTO takeoff_items (takeoff_id, csi_code_id, measurement_type, quantity, unit, annotation_id, description, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [id, csi_code_id, measurement_type, quantity, unit, annotation_id, description, notes]
    );
    
    res.status(201).json({
      success: true,
      data: result.rows[0],
      message: 'Takeoff item added successfully'
    });
    
  } catch (error) {
    console.error('Error adding takeoff item:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to add takeoff item',
      error: error.message
    });
  }
});

// Update takeoff item
router.put('/:id/items/:itemId', authenticateToken, async (req, res) => {
  try {
    const { id, itemId } = req.params;
    const { 
      csi_code_id, 
      measurement_type, 
      quantity, 
      unit, 
      description, 
      notes 
    } = req.body;
    
    // Check permissions
    const takeoffResult = await query(
      'SELECT created_by FROM takeoffs WHERE id = $1',
      [id]
    );
    
    if (takeoffResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Takeoff not found'
      });
    }
    
    if (takeoffResult.rows[0].created_by !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Permission denied'
      });
    }
    
    const result = await query(
      `UPDATE takeoff_items 
       SET csi_code_id = COALESCE($1, csi_code_id),
           measurement_type = COALESCE($2, measurement_type),
           quantity = COALESCE($3, quantity),
           unit = COALESCE($4, unit),
           description = COALESCE($5, description),
           notes = COALESCE($6, notes)
       WHERE id = $7 AND takeoff_id = $8
       RETURNING *`,
      [csi_code_id, measurement_type, quantity, unit, description, notes, itemId, id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Takeoff item not found'
      });
    }
    
    res.json({
      success: true,
      data: result.rows[0],
      message: 'Takeoff item updated successfully'
    });
    
  } catch (error) {
    console.error('Error updating takeoff item:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update takeoff item',
      error: error.message
    });
  }
});

// Delete takeoff item
router.delete('/:id/items/:itemId', authenticateToken, async (req, res) => {
  try {
    const { id, itemId } = req.params;
    
    // Check permissions
    const takeoffResult = await query(
      'SELECT created_by FROM takeoffs WHERE id = $1',
      [id]
    );
    
    if (takeoffResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Takeoff not found'
      });
    }
    
    if (takeoffResult.rows[0].created_by !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Permission denied'
      });
    }
    
    const result = await query(
      'DELETE FROM takeoff_items WHERE id = $1 AND takeoff_id = $2 RETURNING id',
      [itemId, id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Takeoff item not found'
      });
    }
    
    res.json({
      success: true,
      message: 'Takeoff item deleted successfully'
    });
    
  } catch (error) {
    console.error('Error deleting takeoff item:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete takeoff item',
      error: error.message
    });
  }
});

// Import takeoff items to estimate
router.post('/:id/import-to-estimate', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { 
      estimate_id, 
      create_new_estimate = false, 
      new_estimate_name = '',
      mappings = [] // Array of { takeoff_item_id, cost_rate, sell_rate, waste_percentage, description }
    } = req.body;
    
    let targetEstimateId = estimate_id;
    
    // Validate takeoff exists and user has permission
    const takeoffResult = await query(
      'SELECT created_by, project_id FROM takeoffs WHERE id = $1',
      [id]
    );
    
    if (takeoffResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Takeoff not found'
      });
    }
    
    if (takeoffResult.rows[0].created_by !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Permission denied'
      });
    }
    
    // Begin transaction
    await query('BEGIN');
    
    try {
      // Create new estimate if requested
      if (create_new_estimate) {
        if (!new_estimate_name) {
          throw new Error('New estimate name is required');
        }
        
        const newEstimateResult = await query(
          `INSERT INTO estimates (name, project_id, created_by)
           VALUES ($1, $2, $3)
           RETURNING id`,
          [new_estimate_name, takeoffResult.rows[0].project_id, req.user.userId]
        );
        
        targetEstimateId = newEstimateResult.rows[0].id;
      }
      
      // Validate target estimate exists
      const estimateCheck = await query(
        'SELECT id FROM estimates WHERE id = $1',
        [targetEstimateId]
      );
      
      if (estimateCheck.rows.length === 0) {
        throw new Error('Target estimate not found');
      }
      
      // Get current max line number in estimate
      const maxLineResult = await query(
        'SELECT COALESCE(MAX(line_number), 0) as max_line FROM estimate_items WHERE estimate_id = $1',
        [targetEstimateId]
      );
      
      let currentLine = maxLineResult.rows[0].max_line;
      
      // Import each mapping
      for (const mapping of mappings) {
        // Get takeoff item details
        const takeoffItemResult = await query(
          `SELECT ti.*, c.id as csi_code_id
           FROM takeoff_items ti
           JOIN csi_cost_codes c ON ti.csi_code_id = c.id
           WHERE ti.id = $1 AND ti.takeoff_id = $2`,
          [mapping.takeoff_item_id, id]
        );
        
        if (takeoffItemResult.rows.length === 0) {
          continue; // Skip invalid items
        }
        
        const takeoffItem = takeoffItemResult.rows[0];
        currentLine++;
        
        // Create estimate item
        const estimateItemResult = await query(
          `INSERT INTO estimate_items (
            estimate_id, csi_code_id, line_number, description, quantity, unit,
            cost_rate, sell_rate, waste_percentage, notes
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          RETURNING id`,
          [
            targetEstimateId,
            takeoffItem.csi_code_id,
            currentLine,
            mapping.description || takeoffItem.description,
            takeoffItem.quantity,
            takeoffItem.unit,
            mapping.cost_rate || 0,
            mapping.sell_rate || 0,
            mapping.waste_percentage || 0,
            takeoffItem.notes
          ]
        );
        
        // Create mapping record
        await query(
          `INSERT INTO takeoff_estimate_mappings (takeoff_item_id, estimate_item_id, quantity_used)
           VALUES ($1, $2, $3)`,
          [takeoffItem.id, estimateItemResult.rows[0].id, takeoffItem.quantity]
        );
      }
      
      await query('COMMIT');
      
      res.json({
        success: true,
        data: {
          estimate_id: targetEstimateId,
          items_imported: mappings.length
        },
        message: 'Takeoff items imported to estimate successfully'
      });
      
    } catch (error) {
      await query('ROLLBACK');
      throw error;
    }
    
  } catch (error) {
    console.error('Error importing takeoff to estimate:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to import takeoff to estimate',
      error: error.message
    });
  }
});

// Delete takeoff
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    
    // Check permissions
    const takeoffResult = await query(
      'SELECT created_by, drawing_file_id FROM takeoffs WHERE id = $1',
      [id]
    );
    
    if (takeoffResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Takeoff not found'
      });
    }
    
    if (takeoffResult.rows[0].created_by !== req.user.userId && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Permission denied'
      });
    }
    
    // Begin transaction
    await query('BEGIN');
    
    try {
      // Delete takeoff (cascade will handle items and mappings)
      await query('DELETE FROM takeoffs WHERE id = $1', [id]);
      
      // Delete associated drawing file if exists
      if (takeoffResult.rows[0].drawing_file_id) {
        const fileResult = await query(
          'SELECT file_path FROM estimate_attachments WHERE id = $1',
          [takeoffResult.rows[0].drawing_file_id]
        );
        
        if (fileResult.rows.length > 0) {
          try {
            await fs.unlink(fileResult.rows[0].file_path);
          } catch (fileError) {
            console.warn('Could not delete file:', fileError.message);
          }
        }
        
        await query('DELETE FROM estimate_attachments WHERE id = $1', [takeoffResult.rows[0].drawing_file_id]);
      }
      
      await query('COMMIT');
      
      res.json({
        success: true,
        message: 'Takeoff deleted successfully'
      });
      
    } catch (error) {
      await query('ROLLBACK');
      throw error;
    }
    
  } catch (error) {
    console.error('Error deleting takeoff:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete takeoff',
      error: error.message
    });
  }
});

export default router;
