"""change order automation workflow

Adds lightweight change order automation fields so AI-flagged drawing issues can
flow into re-pricing, scheduling, and financial follow-up without replacing the
existing Change Orders module.
"""

from alembic import op  # type: ignore[import-not-found]
import sqlalchemy as sa


revision = '20260427_002'
down_revision = '20260427_001'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        ALTER TABLE change_orders
        ADD COLUMN IF NOT EXISTS lead_bid_id INTEGER NULL REFERENCES leads(id) ON DELETE SET NULL
    """)
    op.execute("""
        ALTER TABLE change_orders
        ADD COLUMN IF NOT EXISTS title VARCHAR(255) NULL
    """)
    op.execute("""
        ALTER TABLE change_orders
        ADD COLUMN IF NOT EXISTS ai_trigger_id INTEGER NULL REFERENCES drawing_annotations(id) ON DELETE SET NULL
    """)
    op.execute("""
        ALTER TABLE change_orders
        ADD COLUMN IF NOT EXISTS revised_amount NUMERIC(14,2) NOT NULL DEFAULT 0
    """)
    op.execute("""
        ALTER TABLE change_orders
        ADD COLUMN IF NOT EXISTS reason JSONB NOT NULL DEFAULT '{}'::jsonb
    """)
    op.execute("""
        ALTER TABLE change_orders
        ADD COLUMN IF NOT EXISTS line_item_changes JSONB NOT NULL DEFAULT '[]'::jsonb
    """)

    op.execute("""
        UPDATE change_orders
        SET revised_amount = COALESCE(revised_amount, approved_amount, 0)
        WHERE revised_amount IS NULL OR revised_amount = 0
    """)
    op.execute("""
        UPDATE change_orders
        SET title = COALESCE(title, description)
        WHERE title IS NULL OR title = ''
    """)

    op.execute("CREATE INDEX IF NOT EXISTS idx_change_orders_lead_bid_id ON change_orders(lead_bid_id)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_change_orders_ai_trigger_id ON change_orders(ai_trigger_id)")

    op.execute("""
        CREATE TABLE IF NOT EXISTS change_order_audit_logs (
            id SERIAL PRIMARY KEY,
            change_order_id INTEGER REFERENCES change_orders(id) ON DELETE CASCADE,
            actor_user_id INTEGER REFERENCES users(id),
            actor_email VARCHAR(255),
            action VARCHAR(80) NOT NULL,
            metadata JSONB,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS idx_change_order_audit_logs_change_order_id ON change_order_audit_logs(change_order_id)")


def downgrade():
    op.execute("DROP INDEX IF EXISTS idx_change_order_audit_logs_change_order_id")
    op.execute("DROP TABLE IF EXISTS change_order_audit_logs")
    op.execute("DROP INDEX IF EXISTS idx_change_orders_ai_trigger_id")
    op.execute("DROP INDEX IF EXISTS idx_change_orders_lead_bid_id")
    op.execute("ALTER TABLE change_orders DROP COLUMN IF EXISTS line_item_changes")
    op.execute("ALTER TABLE change_orders DROP COLUMN IF EXISTS reason")
    op.execute("ALTER TABLE change_orders DROP COLUMN IF EXISTS revised_amount")
    op.execute("ALTER TABLE change_orders DROP COLUMN IF EXISTS ai_trigger_id")
    op.execute("ALTER TABLE change_orders DROP COLUMN IF EXISTS title")
    op.execute("ALTER TABLE change_orders DROP COLUMN IF EXISTS lead_bid_id")
