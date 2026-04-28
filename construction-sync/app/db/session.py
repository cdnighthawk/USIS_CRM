"""Database session management."""
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import sessionmaker, Session
from sqlalchemy.pool import StaticPool
from app.core.config import settings
from app.db.models import Base


# Create engine
if settings.database_is_sqlite:
    engine = create_engine(
        settings.database_url,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        echo=settings.database_echo,
    )
else:
    engine = create_engine(
        settings.database_url,
        pool_size=settings.database_pool_size,
        echo=settings.database_echo,
        pool_pre_ping=True,
    )

# Create session factory
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def init_db():
    """Initialize database tables."""
    Base.metadata.create_all(bind=engine)
    _ensure_ai_reports_columns()


def _ensure_ai_reports_columns() -> None:
    """Backfill newer AI report columns for existing databases."""
    inspector = inspect(engine)
    if "ai_reports" not in inspector.get_table_names():
        return

    existing = {col["name"] for col in inspector.get_columns("ai_reports")}
    statements = []

    if "markdown_path" not in existing:
        statements.append("ALTER TABLE ai_reports ADD COLUMN markdown_path VARCHAR(1024)")
    if "json_path" not in existing:
        statements.append("ALTER TABLE ai_reports ADD COLUMN json_path VARCHAR(1024)")
    if "excel_path" not in existing:
        statements.append("ALTER TABLE ai_reports ADD COLUMN excel_path VARCHAR(1024)")
    if "file_path" not in existing:
        statements.append("ALTER TABLE ai_reports ADD COLUMN file_path VARCHAR(1024)")
    if "json_file_path" not in existing:
        statements.append("ALTER TABLE ai_reports ADD COLUMN json_file_path VARCHAR(1024)")
    if "vision_used" not in existing:
        statements.append("ALTER TABLE ai_reports ADD COLUMN vision_used BOOLEAN DEFAULT FALSE")
    if "vision_model" not in existing:
        statements.append("ALTER TABLE ai_reports ADD COLUMN vision_model VARCHAR(255)")
    if "vision_images_count" not in existing:
        statements.append("ALTER TABLE ai_reports ADD COLUMN vision_images_count INTEGER DEFAULT 0")

    if not statements:
        return

    with engine.begin() as conn:
        for statement in statements:
            conn.execute(text(statement))


def get_db() -> Session:
    """Get database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
