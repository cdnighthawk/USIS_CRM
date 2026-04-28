import express from 'express';
const router = express.Router();

// Placeholder routes
router.get('/', (req, res) => {
  res.json({ success: true, message: 'Route not implemented', data: [] });
});

export default router;
