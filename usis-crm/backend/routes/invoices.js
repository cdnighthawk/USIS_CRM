import express from 'express';
import { query } from '../config/database.js';

const router = express.Router({ mergeParams: true });

// GET /api/projects/:projectId/invoices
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
      `SELECT * FROM invoices ${whereClause} 
       ORDER BY invoice_date DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    const countResult = await query(
      `SELECT COUNT(*) FROM invoices ${whereClause}`,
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
    console.error('Error fetching invoices:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching invoices',
      error: error.message
    });
  }
});

// GET /api/projects/:projectId/invoices/:invoiceId
router.get('/:invoiceId', async (req, res) => {
  try {
    const { projectId, invoiceId } = req.params;

    const result = await query(
      'SELECT * FROM invoices WHERE id = $1 AND project_id = $2',
      [invoiceId, projectId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found'
      });
    }

    res.json({
      success: true,
      data: result.rows[0]
    });
  } catch (error) {
    console.error('Error fetching invoice:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching invoice',
      error: error.message
    });
  }
});

// POST /api/projects/:projectId/invoices
router.post('/', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { invoice_number, amount, invoice_date, due_date, description } = req.body;

    if (!invoice_number || !amount || !invoice_date) {
      return res.status(400).json({
        success: false,
        message: 'invoice_number, amount, and invoice_date are required'
      });
    }

    const result = await query(
      `INSERT INTO invoices 
       (project_id, invoice_number, amount, invoice_date, due_date, description, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
       RETURNING *`,
      [projectId, invoice_number, amount, invoice_date, due_date || null, description || null]
    );

    res.status(201).json({
      success: true,
      data: result.rows[0],
      message: 'Invoice created successfully'
    });
  } catch (error) {
    console.error('Error creating invoice:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating invoice',
      error: error.message
    });
  }
});

// PUT /api/projects/:projectId/invoices/:invoiceId
router.put('/:invoiceId', async (req, res) => {
  try {
    const { projectId, invoiceId } = req.params;
    const { amount, status, paid_date, description } = req.body;

    const result = await query(
      `UPDATE invoices 
       SET amount = COALESCE($1, amount),
           status = COALESCE($2, status),
           paid_date = COALESCE($3, paid_date),
           description = COALESCE($4, description),
           updated_at = NOW()
       WHERE id = $5 AND project_id = $6
       RETURNING *`,
      [amount, status, paid_date, description, invoiceId, projectId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found'
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
      message: 'Invoice updated successfully'
    });
  } catch (error) {
    console.error('Error updating invoice:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating invoice',
      error: error.message
    });
  }
});

// DELETE /api/projects/:projectId/invoices/:invoiceId
router.delete('/:invoiceId', async (req, res) => {
  try {
    const { projectId, invoiceId } = req.params;

    const result = await query(
      'DELETE FROM invoices WHERE id = $1 AND project_id = $2 RETURNING id',
      [invoiceId, projectId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found'
      });
    }

    res.json({
      success: true,
      message: 'Invoice deleted successfully',
      data: { id: invoiceId }
    });
  } catch (error) {
    console.error('Error deleting invoice:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting invoice',
      error: error.message
    });
  }
});

export default router;
