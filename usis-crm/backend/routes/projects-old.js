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
      whereConditions.push(`(project_name ILIKE $${paramIndex} OR project_number ILIKE $${paramIndex})`);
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
    const sortField = ['id', 'project_name', 'created_at', 'status'].includes(sort) ? sort : 'id';
    const sortOrder = order.toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const result = await query(
      `SELECT id, project_name, project_number, description, status, created_at, updated_at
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
      'SELECT * FROM projects WHERE id = $1',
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
    const { project_name, project_number, description, status = 'planning' } = req.body;

    if (!project_name) {
      return res.status(400).json({
        success: false,
        message: 'project_name is required'
      });
    }

    const result = await query(
      `INSERT INTO projects (project_name, project_number, description, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, NOW(), NOW())
       RETURNING *`,
      [project_name, project_number || null, description || null, status]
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
    const { project_name, project_number, description, status } = req.body;

    const result = await query(
      `UPDATE projects 
       SET project_name = COALESCE($1, project_name),
           project_number = COALESCE($2, project_number),
           description = COALESCE($3, description),
           status = COALESCE($4, status),
           updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [project_name, project_number, description, status, req.params.id]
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
      'DELETE FROM projects WHERE id = $1 RETURNING *',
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

    // Get total count
    const countQuery = `SELECT COUNT(*) as total FROM projects ${whereClause}`;
    const [countResult] = await pool.execute(countQuery, params);
    const total = countResult[0].total;

    // Get projects
    const projectsQuery = `
      SELECT 
        id,
        project_name,
        project_number,
        client_company_name,
        location_city,
        location_state,
        submission_state,
        estimated_value,
        assigned_estimator,
        created_at,
        updated_at,
        due_date,
        project_status
      FROM projects 
      ${whereClause}
      ORDER BY ${mysql.escapeId(sort)} ${order === 'asc' ? 'ASC' : 'DESC'}
      LIMIT ? OFFSET ?
    `;
    
    const [projects] = await pool.execute(projectsQuery, [...params, parseInt(limit), offset]);

    res.json({
      success: true,
      data: {
        projects,
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / parseInt(limit))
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

// GET /api/projects/active - Get only active projects
router.get('/active', async (req, res) => {
  try {
    const { page = 0, limit = 10 } = req.query;
    const offset = parseInt(page) * parseInt(limit);

    const [projects] = await pool.execute(`
      SELECT 
        id,
        project_name,
        project_number,
        client_company_name,
        location_city,
        location_state,
        submission_state,
        estimated_value,
        assigned_estimator,
        created_at,
        updated_at,
        due_date,
        project_status
      FROM projects 
      WHERE submission_state IN ('ACCEPTED', 'ACTIVE') 
      OR project_status IN ('active', 'active-warranty')
      ORDER BY updated_at DESC
      LIMIT ? OFFSET ?
    `, [parseInt(limit), offset]);

    // Get total count
    const [countResult] = await pool.execute(`
      SELECT COUNT(*) as total 
      FROM projects 
      WHERE submission_state IN ('ACCEPTED', 'ACTIVE') 
      OR project_status IN ('active', 'active-warranty')
    `);

    res.json({
      success: true,
      data: {
        projects,
        total: countResult[0].total,
        page: parseInt(page),
        limit: parseInt(limit)
      }
    });
  } catch (error) {
    console.error('Error fetching active projects:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching active projects',
      error: error.message
    });
  }
});

// GET /api/projects/:id - Get specific project
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    const [projects] = await pool.execute(`
      SELECT * FROM projects WHERE id = ?
    `, [id]);

    if (projects.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Project not found'
      });
    }

    res.json({
      success: true,
      data: projects[0]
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
    const {
      project_name,
      project_number,
      client_company_name,
      location_city,
      location_state,
      estimated_value,
      assigned_estimator,
      submission_state = 'LEAD',
      project_status = 'lead'
    } = req.body;

    const [result] = await pool.execute(`
      INSERT INTO projects (
        project_name,
        project_number,
        client_company_name,
        location_city,
        location_state,
        estimated_value,
        assigned_estimator,
        submission_state,
        project_status,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
    `, [
      project_name,
      project_number,
      client_company_name,
      location_city,
      location_state,
      estimated_value || 0,
      assigned_estimator,
      submission_state,
      project_status
    ]);

    res.json({
      success: true,
      data: {
        id: result.insertId,
        message: 'Project created successfully'
      }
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
    const { id } = req.params;
    const updates = req.body;
    
    // Build dynamic update query
    const updateFields = [];
    const values = [];
    
    Object.keys(updates).forEach(key => {
      if (updates[key] !== undefined) {
        updateFields.push(`${mysql.escapeId(key)} = ?`);
        values.push(updates[key]);
      }
    });
    
    if (updateFields.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid fields to update'
      });
    }

    updateFields.push('updated_at = NOW()');
    values.push(id);

    const query = `UPDATE projects SET ${updateFields.join(', ')} WHERE id = ?`;
    await pool.execute(query, values);

    res.json({
      success: true,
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
    const { id } = req.params;
    
    await pool.execute('DELETE FROM projects WHERE id = ?', [id]);

    res.json({
      success: true,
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

// GET /api/projects/dashboard/metrics - Get dashboard metrics
router.get('/dashboard/metrics', async (req, res) => {
  try {
    const [metrics] = await pool.execute(`
      SELECT 
        COUNT(*) as total_projects,
        COUNT(CASE WHEN submission_state IN ('ACCEPTED', 'ACTIVE') THEN 1 END) as active_projects,
        COUNT(CASE WHEN submission_state = 'LEAD' THEN 1 END) as leads,
        COUNT(CASE WHEN submission_state = 'ESTIMATE' THEN 1 END) as estimates,
        SUM(CASE WHEN submission_state IN ('ACCEPTED', 'ACTIVE') THEN estimated_value ELSE 0 END) as active_value,
        SUM(estimated_value) as total_value
      FROM projects
    `);

    res.json({
      success: true,
      data: metrics[0]
    });
  } catch (error) {
    console.error('Error fetching dashboard metrics:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching dashboard metrics',
      error: error.message
    });
  }
});

module.exports = router;
