-- Feature 5E migration: detected scale persistence for drawing takeoffs
-- Date: 2026-04-17

ALTER TABLE drawings
ADD COLUMN IF NOT EXISTS detected_scale JSONB DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_drawings_detected_scale_gin
ON drawings
USING GIN (detected_scale);
