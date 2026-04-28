import express from 'express';
import { query } from '../config/database.js';

const router = express.Router();

// Get all BC filter settings
router.get('/', async (req, res) => {
  try {
    const result = await query(
      `SELECT id, setting_type, value, created_at, updated_at 
       FROM bc_filter_settings 
       ORDER BY setting_type, value`
    );

    // Group settings by type
    const settings = {
      auto_accept_gcs: [],
      auto_decline_gcs: [],
      no_work_states: []
    };

    result.rows.forEach(row => {
      if (settings[row.setting_type]) {
        settings[row.setting_type].push({
          id: row.id,
          value: row.value,
          createdAt: row.created_at,
          updatedAt: row.updated_at
        });
      }
    });

    res.json({
      success: true,
      data: settings,
    });
  } catch (error) {
    console.error('Get BC settings error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve BC settings',
      error: error.message,
    });
  }
});

// Add a new setting
router.post('/', async (req, res) => {
  try {
    const { setting_type, value } = req.body;

    // Validate input
    if (!setting_type || !value) {
      return res.status(400).json({
        success: false,
        message: 'Setting type and value are required',
      });
    }

    // Validate setting_type
    const validTypes = ['auto_accept_gcs', 'auto_decline_gcs', 'no_work_states'];
    if (!validTypes.includes(setting_type)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid setting type',
      });
    }

    // Check if setting already exists
    const existingResult = await query(
      'SELECT id FROM bc_filter_settings WHERE setting_type = $1 AND value = $2',
      [setting_type, value]
    );

    if (existingResult.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Setting already exists',
      });
    }

    const result = await query(
      `INSERT INTO bc_filter_settings (setting_type, value) 
       VALUES ($1, $2) 
       RETURNING id, setting_type, value, created_at, updated_at`,
      [setting_type, value]
    );

    res.status(201).json({
      success: true,
      data: {
        id: result.rows[0].id,
        settingType: result.rows[0].setting_type,
        value: result.rows[0].value,
        createdAt: result.rows[0].created_at,
        updatedAt: result.rows[0].updated_at,
      },
    });
  } catch (error) {
    console.error('Create BC setting error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create BC setting',
      error: error.message,
    });
  }
});

// Update a setting
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { value } = req.body;

    if (!value) {
      return res.status(400).json({
        success: false,
        message: 'Value is required',
      });
    }

    const result = await query(
      `UPDATE bc_filter_settings 
       SET value = $1, updated_at = CURRENT_TIMESTAMP 
       WHERE id = $2 
       RETURNING id, setting_type, value, created_at, updated_at`,
      [value, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Setting not found',
      });
    }

    res.json({
      success: true,
      data: {
        id: result.rows[0].id,
        settingType: result.rows[0].setting_type,
        value: result.rows[0].value,
        createdAt: result.rows[0].created_at,
        updatedAt: result.rows[0].updated_at,
      },
    });
  } catch (error) {
    console.error('Update BC setting error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update BC setting',
      error: error.message,
    });
  }
});

// Delete a setting
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const result = await query(
      'DELETE FROM bc_filter_settings WHERE id = $1 RETURNING id',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Setting not found',
      });
    }

    res.json({
      success: true,
      message: 'Setting deleted successfully',
    });
  } catch (error) {
    console.error('Delete BC setting error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete BC setting',
      error: error.message,
    });
  }
});

export default router;
