import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import { query } from '../config/database.js';

const router = express.Router();

// ES6 module path resolution
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Create uploads directory structure
const uploadsDir = path.join(__dirname, '../uploads');
const ensureUploadsDir = async () => {
  try {
    await fs.access(uploadsDir);
  } catch {
    await fs.mkdir(uploadsDir, { recursive: true });
  }
};

// Multer configuration for file uploads
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    const { projectId } = req.params;
    const { type = 'general' } = req.body; // drawings, specs, general
    
    const projectDir = path.join(uploadsDir, 'projects', projectId, type);
    
    try {
      await fs.mkdir(projectDir, { recursive: true });
      cb(null, projectDir);
    } catch (error) {
      cb(error);
    }
  },
  filename: (req, file, cb) => {
    // Generate unique filename with timestamp
    const timestamp = Date.now();
    const originalName = path.parse(file.originalname);
    const filename = `${originalName.name}_${timestamp}${originalName.ext}`;
    cb(null, filename);
  }
});

// File filter - only allow certain file types
const fileFilter = (req, file, cb) => {
  const allowedTypes = {
    'drawings': ['.pdf', '.dwg', '.dxf', '.png', '.jpg', '.jpeg'],
    'specs': ['.pdf', '.doc', '.docx', '.txt'],
    'general': ['.pdf', '.doc', '.docx', '.txt', '.png', '.jpg', '.jpeg', '.xls', '.xlsx']
  };
  
  const fileType = req.body.type || 'general';
  const fileExt = path.extname(file.originalname).toLowerCase();
  
  if (allowedTypes[fileType].includes(fileExt)) {
    cb(null, true);
  } else {
    cb(new Error(`File type ${fileExt} not allowed for ${fileType}`), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 500 * 1024 * 1024, // 500MB limit for large construction drawings
  }
});

// Initialize uploads directory
ensureUploadsDir();

// Upload file endpoint
router.post('/upload/:projectId', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded'
      });
    }

    const { projectId } = req.params;
    const { type = 'general', description = '' } = req.body;
    const { filename, originalname, size, mimetype, path: filePath } = req.file;

    // Save file metadata to database
    const result = await query(
      `INSERT INTO project_files 
       (project_id, filename, original_name, file_path, file_type, file_size, mime_type, description, uploaded_by, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
       RETURNING *`,
      [projectId, filename, originalname, filePath, type, size, mimetype, description, req.user?.id || 1]
    );

    res.json({
      success: true,
      data: result.rows[0],
      message: 'File uploaded successfully'
    });
  } catch (error) {
    console.error('File upload error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to upload file'
    });
  }
});

// Get files for a project
router.get('/project/:projectId', async (req, res) => {
  try {
    const { projectId } = req.params;
    const { type } = req.query; // Optional filter by type

    let queryText = `
      SELECT pf.*, u.first_name || ' ' || u.last_name as uploaded_by_name
      FROM project_files pf
      LEFT JOIN users u ON pf.uploaded_by = u.id
      WHERE pf.project_id = $1
    `;
    const queryParams = [projectId];

    if (type) {
      queryText += ` AND pf.file_type = $2`;
      queryParams.push(type);
    }

    queryText += ` ORDER BY pf.created_at DESC`;

    const result = await query(queryText, queryParams);

    res.json({
      success: true,
      data: result.rows
    });
  } catch (error) {
    console.error('Get files error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve files'
    });
  }
});

// Download file endpoint
router.get('/download/:fileId', async (req, res) => {
  try {
    const { fileId } = req.params;

    const result = await query(
      'SELECT * FROM project_files WHERE id = $1',
      [fileId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'File not found'
      });
    }

    const file = result.rows[0];
    const filePath = file.file_path;

    // Check if file exists
    try {
      await fs.access(filePath);
    } catch {
      return res.status(404).json({
        success: false,
        message: 'File not found on disk'
      });
    }

    // Set appropriate headers
    res.setHeader('Content-Type', file.mime_type);
    res.setHeader('Content-Disposition', `attachment; filename="${file.original_name}"`);
    
    // Send file
    res.sendFile(path.resolve(filePath));
  } catch (error) {
    console.error('Download file error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to download file'
    });
  }
});

// Delete file endpoint
router.delete('/:fileId', async (req, res) => {
  try {
    const { fileId } = req.params;

    const result = await query(
      'SELECT * FROM project_files WHERE id = $1',
      [fileId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'File not found'
      });
    }

    const file = result.rows[0];

    // Delete file from disk
    try {
      await fs.unlink(file.file_path);
    } catch (error) {
      console.warn('Could not delete file from disk:', error.message);
    }

    // Delete from database
    await query('DELETE FROM project_files WHERE id = $1', [fileId]);

    res.json({
      success: true,
      message: 'File deleted successfully'
    });
  } catch (error) {
    console.error('Delete file error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete file'
    });
  }
});

// Serve files endpoint (for viewing PDFs in browser)
router.get('/view/:fileId', async (req, res) => {
  try {
    const { fileId } = req.params;

    const result = await query(
      'SELECT * FROM project_files WHERE id = $1',
      [fileId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'File not found'
      });
    }

    const file = result.rows[0];
    const filePath = file.file_path;

    // Check if file exists
    try {
      await fs.access(filePath);
    } catch {
      return res.status(404).json({
        success: false,
        message: 'File not found on disk'
      });
    }

    // Set appropriate headers for viewing in browser
    res.setHeader('Content-Type', file.mime_type);
    res.setHeader('Content-Disposition', `inline; filename="${file.original_name}"`);
    
    // Send file
    res.sendFile(path.resolve(filePath));
  } catch (error) {
    console.error('View file error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to view file'
    });
  }
});

export default router;
