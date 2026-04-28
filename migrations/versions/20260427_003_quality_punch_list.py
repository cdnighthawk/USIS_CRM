"""quality compliance punch list and safety logs

Adds punch list, punch item audit logs, and daily safety log tables so AI photo
review can generate compliance items for government and commercial projects.
"""

from alembic import op  # type: ignore[import-not-found]
import sqlalchemy as sa


revision = '20260427_003'
down_revision = '20260427_002'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("CREATE SEQUENCE IF NOT EXISTS punch_item_number_seq START 1")

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS punch_items (
            id SERIAL PRIMARY KEY,
            punch_number VARCHAR(32),
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            lead_bid_id INTEGER NULL REFERENCES leads(id) ON DELETE SET NULL,
            change_order_id INTEGER NULL REFERENCES change_orders(id) ON DELETE SET NULL,
            ai_review_id INTEGER NULL REFERENCES drawing_annotations(id) ON DELETE SET NULL,
            source_type VARCHAR(40) NOT NULL DEFAULT 'manual',
            title VARCHAR(255),
            status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
            severity VARCHAR(20) NOT NULL DEFAULT 'minor',
            trade_type VARCHAR(120),
            trade_name VARCHAR(120),
            location VARCHAR(255),
            sheet_number VARCHAR(80),
            description TEXT NOT NULL,
            assigned_company_id INTEGER NULL REFERENCES companies(id) ON DELETE SET NULL,
            assigned_contact_id INTEGER NULL REFERENCES contacts(id) ON DELETE SET NULL,
            due_date TIMESTAMP,
            resolved_at TIMESTAMP,
            resolution_notes TEXT,
            photos JSONB NOT NULL DEFAULT '[]'::jsonb,
            ai_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_from_ai BOOLEAN NOT NULL DEFAULT FALSE,
            vendor_visible BOOLEAN NOT NULL DEFAULT TRUE,
            created_by INTEGER NULL REFERENCES users(id),
            updated_by INTEGER NULL REFERENCES users(id),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            is_deleted BOOLEAN NOT NULL DEFAULT FALSE
        )
        """
    )

    op.execute(
        """
        WITH missing AS (
            SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
            FROM punch_items
            WHERE punch_number IS NULL OR punch_number = ''
        )
        UPDATE punch_items p
        SET punch_number = 'PN-' || LPAD(missing.rn::text, 6, '0')
        FROM missing
        WHERE p.id = missing.id
        """
    )
    op.execute("SELECT setval('punch_item_number_seq', COALESCE((SELECT MAX(id) FROM punch_items), 0))")
    op.execute("ALTER TABLE punch_items ALTER COLUMN punch_number SET DEFAULT ('PN-' || LPAD(nextval('punch_item_number_seq')::text, 6, '0'))")
    op.execute("ALTER TABLE punch_items ALTER COLUMN punch_number SET NOT NULL")
    op.execute("CREATE UNIQUE INDEX IF NOT EXISTS uq_punch_items_punch_number ON punch_items(punch_number)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_punch_items_project_id ON punch_items(project_id)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_punch_items_status ON punch_items(status)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_punch_items_severity ON punch_items(severity)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_punch_items_trade_type ON punch_items(trade_type)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_punch_items_assigned_company_id ON punch_items(assigned_company_id)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_punch_items_lead_bid_id ON punch_items(lead_bid_id)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_punch_items_change_order_id ON punch_items(change_order_id)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_punch_items_ai_review_id ON punch_items(ai_review_id)")

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS punch_item_audit_logs (
            id SERIAL PRIMARY KEY,
            punch_item_id INTEGER NOT NULL REFERENCES punch_items(id) ON DELETE CASCADE,
            actor_user_id INTEGER REFERENCES users(id),
            actor_email VARCHAR(255),
            action VARCHAR(80) NOT NULL,
            metadata JSONB DEFAULT '{}'::jsonb,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS idx_punch_item_audit_logs_punch_item_id ON punch_item_audit_logs(punch_item_id)")

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS daily_safety_logs (
            id SERIAL PRIMARY KEY,
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            log_date DATE NOT NULL,
            weather VARCHAR(120),
            crew_count INTEGER,
            notes TEXT,
            ai_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_by INTEGER REFERENCES users(id),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(project_id, log_date)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS idx_daily_safety_logs_project_id ON daily_safety_logs(project_id)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_daily_safety_logs_log_date ON daily_safety_logs(log_date)")


def downgrade():
    op.execute("DROP INDEX IF EXISTS idx_daily_safety_logs_log_date")
    op.execute("DROP INDEX IF EXISTS idx_daily_safety_logs_project_id")
    op.execute("DROP TABLE IF EXISTS daily_safety_logs")
    op.execute("DROP INDEX IF EXISTS idx_punch_item_audit_logs_punch_item_id")
    op.execute("DROP TABLE IF EXISTS punch_item_audit_logs")
    for index_name in [
        'idx_punch_items_ai_review_id',
        'idx_punch_items_change_order_id',
        'idx_punch_items_lead_bid_id',
        'idx_punch_items_assigned_company_id',
        'idx_punch_items_trade_type',
        'idx_punch_items_severity',
        'idx_punch_items_status',
        'idx_punch_items_project_id',
        'uq_punch_items_punch_number',
    ]:
        op.execute(f'DROP INDEX IF EXISTS {index_name}')
    op.execute("ALTER TABLE punch_items ALTER COLUMN punch_number DROP DEFAULT")
    op.execute("DROP TABLE IF EXISTS punch_items")
    op.execute("DROP SEQUENCE IF EXISTS punch_item_number_seq")
