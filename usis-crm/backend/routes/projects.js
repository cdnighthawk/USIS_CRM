import express from 'express';
import { query } from '../config/database.js';

const router = express.Router();

// GET /api/projects - Get all projects with filtering and pagination
router.get('/', async (req, res) => {
  try {
    const { 
      page = 0, 
      limit = 10, 
      search = '', 
      status = '', 
      sort = 'id',
      order = 'desc'
    } = req.query;

    const offset = parseInt(page) * parseInt(limit);
    
    let whereConditions = [];
    let queryParams = [];
    let paramIndex = 1;

    if (search) {
      whereConditions.push(`(name ILIKE $${paramIndex} OR project_number ILIKE $${paramIndex})`);
      queryParams.push(`%${search}%`);
      paramIndex++;
    }

    if (status) {
      whereConditions.push(`status = $${paramIndex}`);
      queryParams.push(status);
      paramIndex++;
    }

    const whereClause = whereConditions.length > 0 
      ? 'WHERE ' + whereConditions.join(' AND ')
      : '';

    // Get total count
    const countResult = await query(
      `SELECT COUNT(*) FROM projects ${whereClause}`,
      queryParams
    );

    // Get paginated results
    const sortField = ['project_id', 'name', 'created_at', 'status'].includes(sort) ? sort : 'project_id';
    const sortOrder = order.toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const result = await query(
      `SELECT project_id, name, project_number, status, client, due_date, created_at, updated_at
       FROM projects 
       ${whereClause}
       ORDER BY ${sortField} ${sortOrder}
       LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
      [...queryParams, limit, offset]
    );

    res.json({
      success: true,
      data: result.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(countResult.rows[0].count),
        pages: Math.ceil(countResult.rows[0].count / limit)
      }
    });
  } catch (error) {
    console.error('Error fetching projects:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching projects',
      error: error.message
    });
  }
});

// GET /api/projects/:id - Get single project
router.get('/:id', async (req, res) => {
  try {
    const result = await query(
      'SELECT * FROM projects WHERE project_id = $1',
      [req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Project not found'
      });
    }

    res.json({
      success: true,
      data: result.rows[0]
    });
  } catch (error) {
    console.error('Error fetching project:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching project',
      error: error.message
    });
  }
});

// POST /api/projects - Create new project
router.post('/', async (req, res) => {
  try {
    const { name, project_number, client, status = 'planning' } = req.body;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'name is required'
      });
    }

    const result = await query(
      `INSERT INTO projects (name, project_number, client, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, NOW(), NOW())
       RETURNING project_id, name, project_number, client, status, created_at, updated_at`,
      [name, project_number || null, client || null, status]
    );

    res.status(201).json({
      success: true,
      data: result.rows[0],
      message: 'Project created successfully'
    });
  } catch (error) {
    console.error('Error creating project:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating project',
      error: error.message
    });
  }
});

// PUT /api/projects/:id - Update project
router.put('/:id', async (req, res) => {
  try {
    const { name, project_number, client, status } = req.body;

    const result = await query(
      `UPDATE projects 
       SET name = COALESCE($1, name),
           project_number = COALESCE($2, project_number),
           client = COALESCE($3, client),
           status = COALESCE($4, status),
           updated_at = NOW()
       WHERE project_id = $5
       RETURNING project_id, name, project_number, client, status, created_at, updated_at`,
      [name, project_number, client, status, req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Project not found'
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
      message: 'Project updated successfully'
    });
  } catch (error) {
    console.error('Error updating project:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating project',
      error: error.message
    });
  }
});

// DELETE /api/projects/:id - Delete project
router.delete('/:id', async (req, res) => {
  try {
    const result = await query(
      'DELETE FROM projects WHERE project_id = $1 RETURNING *',
      [req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Project not found'
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
      message: 'Project deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting project:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting project',
      error: error.message
    });
  }
});

export default router;
