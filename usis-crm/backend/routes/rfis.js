import express from 'express';
import { query } from '../config/database.js';

const router = express.Router({ mergeParams: true });

// GET /api/projects/:projectId/rfis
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
      `SELECT * FROM rfis ${whereClause} 
       ORDER BY response_due_date DESC NULLS LAST, created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    const countResult = await query(
      `SELECT COUNT(*) FROM rfis ${whereClause}`,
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
    console.error('Error fetching RFIs:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching RFIs',
      error: error.message
    });
  }
});

// GET /api/projects/:projectId/rfis/:rfiId
router.get('/:rfiId', async (req, res) => {
  try {
    const { projectId, rfiId } = req.params;

    const result = await query(
      'SELECT * FROM rfis WHERE id = $1 AND project_id = $2',
      [rfiId, projectId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'RFI not found'
      });
    }

    res.json({
      success: true,
      data: result.rows[0]
    });
  } catch (error) {
    console.error('Error fetching RFI:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching RFI',
      error: error.message
    });
  }
});

// POST /api/projects/:projectId/rfis
router.post('/', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { rfi_number, question, assigned_to, response_due_date, created_by } = req.body;

    if (!rfi_number || !question) {
      return res.status(400).json({
        success: false,
        message: 'rfi_number and question are required'
      });
    }

    const result = await query(
      `INSERT INTO rfis 
       (project_id, rfi_number, question, assigned_to, response_due_date, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
       RETURNING *`,
      [projectId, rfi_number, question, assigned_to || null, response_due_date || null, created_by || null]
    );

    res.status(201).json({
      success: true,
      data: result.rows[0],
      message: 'RFI created successfully'
    });
  } catch (error) {
    console.error('Error creating RFI:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating RFI',
      error: error.message
    });
  }
});

// PUT /api/projects/:projectId/rfis/:rfiId
router.put('/:rfiId', async (req, res) => {
  try {
    const { projectId, rfiId } = req.params;
    const { answer, status, response_date, assigned_to } = req.body;

    const result = await query(
      `UPDATE rfis 
       SET answer = COALESCE($1, answer),
           status = COALESCE($2, status),
           response_date = COALESCE($3, response_date),
           assigned_to = COALESCE($4, assigned_to),
           updated_at = NOW()
       WHERE id = $5 AND project_id = $6
       RETURNING *`,
      [answer, status, response_date, assigned_to, rfiId, projectId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'RFI not found'
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
      message: 'RFI updated successfully'
    });
  } catch (error) {
    console.error('Error updating RFI:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating RFI',
      error: error.message
    });
  }
});

// DELETE /api/projects/:projectId/rfis/:rfiId
router.delete('/:rfiId', async (req, res) => {
  try {
    const { projectId, rfiId } = req.params;

    const result = await query(
      'DELETE FROM rfis WHERE id = $1 AND project_id = $2 RETURNING id',
      [rfiId, projectId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'RFI not found'
      });
    }

    res.json({
      success: true,
      message: 'RFI deleted successfully',
      data: { id: rfiId }
    });
  } catch (error) {
    console.error('Error deleting RFI:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting RFI',
      error: error.message
    });
  }
});

export default router;
