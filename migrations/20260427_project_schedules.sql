CREATE TABLE IF NOT EXISTS project_schedules (
    id SERIAL PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    summary TEXT NOT NULL DEFAULT '',
    generated_from_ai BOOLEAN NOT NULL DEFAULT FALSE,
    generated_at TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    delay_days INTEGER NOT NULL DEFAULT 0,
    source_ai_review_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    schedule_json JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_project_schedules_project_id ON project_schedules(project_id);

CREATE TABLE IF NOT EXISTS schedule_task_templates (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    trade_type VARCHAR(120),
    default_duration_days INTEGER NOT NULL DEFAULT 1,
    sequence_order INTEGER NOT NULL DEFAULT 0,
    is_critical BOOLEAN NOT NULL DEFAULT FALSE,
    template_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS schedule_tasks (
    id SERIAL PRIMARY KEY,
    project_schedule_id INTEGER REFERENCES project_schedules(id) ON DELETE CASCADE,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    task_template_id INTEGER NULL REFERENCES schedule_task_templates(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    trade_type VARCHAR(120),
    status VARCHAR(24) NOT NULL DEFAULT 'planned',
    sequence_order INTEGER NOT NULL DEFAULT 0,
    duration_days INTEGER NOT NULL DEFAULT 1,
    start_offset_days INTEGER NOT NULL DEFAULT 0,
    start_date DATE,
    end_date DATE,
    source_type VARCHAR(40) NOT NULL DEFAULT 'ai',
    source_ref_type VARCHAR(40),
    source_ref_id INTEGER,
    lead_bid_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
    punch_item_id INTEGER REFERENCES punch_items(id) ON DELETE SET NULL,
    change_order_id INTEGER REFERENCES change_orders(id) ON DELETE SET NULL,
    dependency_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    task_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_schedule_tasks_project_id ON schedule_tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_schedule_tasks_project_schedule_id ON schedule_tasks(project_schedule_id);
CREATE INDEX IF NOT EXISTS idx_schedule_tasks_due ON schedule_tasks(project_id, end_date);

ALTER TABLE projects ADD COLUMN IF NOT EXISTS schedule_summary TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS schedule_delay_days INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS schedule_updated_at TIMESTAMP;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS schedule_delay_days INTEGER NOT NULL DEFAULT 0;
ALTER TABLE punch_items ADD COLUMN IF NOT EXISTS schedule_delay_days INTEGER NOT NULL DEFAULT 0;
ALTER TABLE change_orders ADD COLUMN IF NOT EXISTS schedule_delay_days INTEGER NOT NULL DEFAULT 0;
