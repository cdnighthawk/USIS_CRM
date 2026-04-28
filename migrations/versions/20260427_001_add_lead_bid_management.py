"""add lead bid management support

This migration extends the existing CRM lead table so the new Lead & Bid module
can reuse the current lead/opportunity workflow without regressing RFP or project
behavior.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260427_001'
down_revision = '20260419_001'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("CREATE SEQUENCE IF NOT EXISTS lead_number_seq START 1")

    lead_columns = [
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS lead_number VARCHAR(32)",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS bid_status VARCHAR(20) NOT NULL DEFAULT 'INVITED'",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS estimated_value NUMERIC(14,2) NOT NULL DEFAULT 0",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS win_probability NUMERIC(5,2) NOT NULL DEFAULT 50",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS gc_company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS gc_contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS is_government_project BOOLEAN NOT NULL DEFAULT FALSE",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS is_prevailing_wage BOOLEAN NOT NULL DEFAULT FALSE",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS requires_dbe BOOLEAN NOT NULL DEFAULT FALSE",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS requires_bonds BOOLEAN NOT NULL DEFAULT FALSE",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS attached_drawings JSONB NOT NULL DEFAULT '[]'::jsonb",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS scope_notes TEXT",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS ai_review_summary JSONB NOT NULL DEFAULT '{}'::jsonb",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS ai_review_annotation_id INTEGER REFERENCES drawing_annotations(id) ON DELETE SET NULL",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMP",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS awarded_at TIMESTAMP",
        "ALTER TABLE leads ADD COLUMN IF NOT EXISTS lost_at TIMESTAMP",
    ]
    for stmt in lead_columns:
        op.execute(stmt)

    op.execute(
        """
        WITH missing AS (
            SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
            FROM leads
            WHERE lead_number IS NULL OR lead_number = ''
        )
        UPDATE leads l
        SET lead_number = 'BD-' || LPAD(missing.rn::text, 6, '0')
        FROM missing
        WHERE l.id = missing.id
        """
    )
    op.execute("SELECT setval('lead_number_seq', COALESCE((SELECT MAX(id) FROM leads), 0))")
    op.execute("ALTER TABLE leads ALTER COLUMN lead_number SET DEFAULT ('BD-' || LPAD(nextval('lead_number_seq')::text, 6, '0'))")
    op.execute("ALTER TABLE leads ALTER COLUMN lead_number SET NOT NULL")
    op.execute("CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_lead_number ON leads(lead_number)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_leads_bid_status ON leads(bid_status)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_leads_gc_company_id ON leads(gc_company_id)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_leads_gc_contact_id ON leads(gc_contact_id)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_leads_ai_review_annotation_id ON leads(ai_review_annotation_id)")

    op.execute(
        """
        ALTER TABLE drawing_annotations
        ADD COLUMN IF NOT EXISTS lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS idx_drawing_annotations_lead_id ON drawing_annotations(lead_id)")

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS lead_bid_audit_logs (
            id SERIAL PRIMARY KEY,
            lead_id INTEGER REFERENCES leads(id) ON DELETE CASCADE,
            actor_user_id INTEGER REFERENCES users(id),
            actor_email VARCHAR(255),
            action VARCHAR(80) NOT NULL,
            metadata JSONB,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS idx_lead_bid_audit_logs_lead_id ON lead_bid_audit_logs(lead_id)")


def downgrade():
    op.execute("DROP INDEX IF EXISTS idx_lead_bid_audit_logs_lead_id")
    op.execute("DROP TABLE IF EXISTS lead_bid_audit_logs")
    op.execute("DROP INDEX IF EXISTS idx_drawing_annotations_lead_id")
    op.execute(
        """
        ALTER TABLE drawing_annotations
        DROP COLUMN IF EXISTS lead_id
        """
    )

    for index_name in [
        'idx_leads_ai_review_annotation_id',
        'idx_leads_gc_contact_id',
        'idx_leads_gc_company_id',
        'idx_leads_bid_status',
        'uq_leads_lead_number',
    ]:
        op.execute(f'DROP INDEX IF EXISTS {index_name}')

    op.execute("ALTER TABLE leads ALTER COLUMN lead_number DROP DEFAULT")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS ai_review_annotation_id")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS lost_at")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS awarded_at")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS submitted_at")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS ai_review_summary")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS scope_notes")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS attached_drawings")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS requires_bonds")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS requires_dbe")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS is_prevailing_wage")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS is_government_project")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS gc_contact_id")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS gc_company_id")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS win_probability")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS estimated_value")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS bid_status")
    op.execute("ALTER TABLE leads DROP COLUMN IF EXISTS lead_number")
    op.execute("DROP SEQUENCE IF EXISTS lead_number_seq")
