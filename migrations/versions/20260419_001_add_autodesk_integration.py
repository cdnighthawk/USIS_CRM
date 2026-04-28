"""add autodesk integration and bid linking

Repo note:
- This workspace currently uses `projects` and `leads` as the bid-card source of truth,
  so this migration adds Autodesk linkage columns to both tables instead of a missing
  `project_bid` table while keeping the requested file name and intent.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260419_001'
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'autodesk_integration',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('client_id', sa.String(length=255), nullable=False),
        sa.Column('client_secret_encrypted', sa.String(length=512), nullable=False),
        sa.Column('access_token_encrypted', sa.String(length=1024), nullable=True),
        sa.Column('refresh_token_encrypted', sa.String(length=1024), nullable=True),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('scopes', sa.String(length=255), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('uq_autodesk_integration_user', 'autodesk_integration', ['user_id'], unique=True)

    for table_name in ('projects', 'leads'):
        op.add_column(table_name, sa.Column('autodesk_opportunity_id', sa.String(length=255), nullable=True))
        op.add_column(table_name, sa.Column('autodesk_project_id', sa.String(length=255), nullable=True))

    op.add_column('drawings', sa.Column('last_revision_checked_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('documents', sa.Column('source', sa.String(length=32), nullable=True, server_default='manual'))


def downgrade():
    op.drop_column('documents', 'source')
    op.drop_column('drawings', 'last_revision_checked_at')
    for table_name in ('leads', 'projects'):
        op.drop_column(table_name, 'autodesk_project_id')
        op.drop_column(table_name, 'autodesk_opportunity_id')
    op.drop_index('uq_autodesk_integration_user', table_name='autodesk_integration')
    op.drop_table('autodesk_integration')
