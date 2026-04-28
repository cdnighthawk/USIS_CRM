import express from 'express';
import { query } from '../config/database.js';

const router = express.Router({ mergeParams: true });

// GET /api/projects/:projectId/submittals
router.get('/', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { status, limit = 50, offset = 0 } = req.query;

    let whereClause = 'WHERE project_id = $1';
    let params = [projectId];

    if (status) {
      whereClause += ' AND status = $2';
      params.push(status);
    }

    const result = await query(
      `SELECT * FROM submittals ${whereClause} 
       ORDER BY due_date DESC NULLS LAST, created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    const countResult = await query(
      `SELECT COUNT(*) FROM submittals ${whereClause}`,
      params
    );

    res.json({
      success: true,
      data: result.rows,
      pagination: {
        total: parseInt(countResult.rows[0].count),
        limit: parseInt(limit),
        offset: parseInt(offset)
      }
    });
  } catch (error) {
    console.error('Error fetching submittals:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching submittals',
      error: error.message
    });
  }
});

// GET /api/projects/:projectId/submittals/:submittalId
router.get('/:submittalId', async (req, res) => {
  try {
    const { projectId, submittalId } = req.params;

    const result = await query(
      'SELECT * FROM submittals WHERE id = $1 AND project_id = $2',
      [submittalId, projectId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Submittal not found'
      });
    }

    res.json({
      success: true,
      data: result.rows[0]
    });
  } catch (error) {
    console.error('Error fetching submittal:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching submittal',
      error: error.message
    });
  }
});

// POST /api/projects/:projectId/submittals
router.post('/', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { submittal_number, description, spec_section, due_date } = req.body;

    if (!submittal_number) {
      return res.status(400).json({
        success: false,
        message: 'submittal_number is required'
      });
    }

    const result = await query(
      `INSERT INTO submittals 
       (project_id, submittal_number, description, spec_section, due_date, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
       RETURNING *`,
      [projectId, submittal_number, description || null, spec_section || null, due_date || null]
    );

    res.status(201).json({
      success: true,
      data: result.rows[0],
      message: 'Submittal created successfully'
    });
  } catch (error) {
    console.error('Error creating submittal:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating submittal',
      error: error.message
    });
  }
});

// PUT /api/projects/:projectId/submittals/:submittalId
router.put('/:submittalId', async (req, res) => {
  try {
    const { projectId, submittalId } = req.params;
    const { description, status, approved_date, approved_by, notes } = req.body;

    const result = await query(
      `UPDATE submittals 
       SET description = COALESCE($1, description),
           status = COALESCE($2, status),
           approved_date = COALESCE($3, approved_date),
           approved_by = COALESCE($4, approved_by),
           notes = COALESCE($5, notes),
           updated_at = NOW()
       WHERE id = $6 AND project_id = $7
       RETURNING *`,
      [description, status, approved_date, approved_by, notes, submittalId, projectId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Submittal not found'
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
      message: 'Submittal updated successfully'
    });
  } catch (error) {
    console.error('Error updating submittal:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating submittal',
      error: error.message
    });
  }
});

// DELETE /api/projects/:projectId/submittals/:submittalId
router.delete('/:submittalId', async (req, res) => {
  try {
    const { projectId, submittalId } = req.params;

    const result = await query(
      'DELETE FROM submittals WHERE id = $1 AND project_id = $2 RETURNING id',
      [submittalId, projectId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Submittal not found'
      });
    }

    res.json({
      success: true,
      message: 'Submittal deleted successfully',
      data: { id: submittalId }
    });
  } catch (error) {
    console.error('Error deleting submittal:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting submittal',
      error: error.message
    });
  }
});

export default router;
