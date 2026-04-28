import express from 'express';
import { query } from '../config/database.js';

const router = express.Router({ mergeParams: true });

// GET /api/projects/:projectId/safety-data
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
      `SELECT * FROM safety_data ${whereClause} 
       ORDER BY incident_date DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    const countResult = await query(
      `SELECT COUNT(*) FROM safety_data ${whereClause}`,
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
    console.error('Error fetching safety data:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching safety data',
      error: error.message
    });
  }
});

// GET /api/projects/:projectId/safety-data/:safetyId
router.get('/:safetyId', async (req, res) => {
  try {
    const { projectId, safetyId } = req.params;

    const result = await query(
      'SELECT * FROM safety_data WHERE id = $1 AND project_id = $2',
      [safetyId, projectId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Safety record not found'
      });
    }

    res.json({
      success: true,
      data: result.rows[0]
    });
  } catch (error) {
    console.error('Error fetching safety record:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching safety record',
      error: error.message
    });
  }
});

// POST /api/projects/:projectId/safety-data
router.post('/', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { incident_date, type, description, severity, reported_by } = req.body;

    if (!incident_date || !type || !description) {
      return res.status(400).json({
        success: false,
        message: 'incident_date, type, and description are required'
      });
    }

    const result = await query(
      `INSERT INTO safety_data 
       (project_id, incident_date, type, description, severity, reported_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
       RETURNING *`,
      [projectId, incident_date, type, description, severity || null, reported_by || null]
    );

    res.status(201).json({
      success: true,
      data: result.rows[0],
      message: 'Safety record created successfully'
    });
  } catch (error) {
    console.error('Error creating safety record:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating safety record',
      error: error.message
    });
  }
});

// PUT /api/projects/:projectId/safety-data/:safetyId
router.put('/:safetyId', async (req, res) => {
  try {
    const { projectId, safetyId } = req.params;
    const { status, remediation, remediation_date, inspector_name } = req.body;

    const result = await query(
      `UPDATE safety_data 
       SET status = COALESCE($1, status),
           remediation = COALESCE($2, remediation),
           remediation_date = COALESCE($3, remediation_date),
           inspector_name = COALESCE($4, inspector_name),
           updated_at = NOW()
       WHERE id = $5 AND project_id = $6
       RETURNING *`,
      [status, remediation, remediation_date, inspector_name, safetyId, projectId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Safety record not found'
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
      message: 'Safety record updated successfully'
    });
  } catch (error) {
    console.error('Error updating safety record:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating safety record',
      error: error.message
    });
  }
});

// DELETE /api/projects/:projectId/safety-data/:safetyId
router.delete('/:safetyId', async (req, res) => {
  try {
    const { projectId, safetyId } = req.params;

    const result = await query(
      'DELETE FROM safety_data WHERE id = $1 AND project_id = $2 RETURNING id',
      [safetyId, projectId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Safety record not found'
      });
    }

    res.json({
      success: true,
      message: 'Safety record deleted successfully',
      data: { id: safetyId }
    });
  } catch (error) {
    console.error('Error deleting safety record:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting safety record',
      error: error.message
    });
  }
});

export default router;
