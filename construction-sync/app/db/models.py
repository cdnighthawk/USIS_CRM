"""
SQLAlchemy ORM models for multi-platform construction document sync.
Supports Procore, Autodesk ACC, and HammerTech.
"""
from enum import Enum as PyEnum
from sqlalchemy import (
    Column, String, Integer, DateTime, Boolean, JSON, 
    LargeBinary, Enum as SQLEnum, ForeignKey, Text, Float
)
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from datetime import datetime
import json
from cryptography.fernet import Fernet
from app.core.config import settings

Base = declarative_base()


class PlatformEnum(str, PyEnum):
    """Supported construction platforms."""
    PROCORE = "procore"
    ACC = "acc"  # Autodesk Construction Cloud
    HAMMERTECH = "hammertech"


class AuthTypeEnum(str, PyEnum):
    """Supported authentication methods."""
    OAUTH2_CLIENT_CREDENTIALS = "oauth2_client_credentials"
    OAUTH2_AUTHORIZATION_CODE = "oauth2_authorization_code"
    API_KEY = "api_key"


class SyncStatusEnum(str, PyEnum):
    """Sync job status."""
    PENDING = "pending"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"
    PARTIAL = "partial"  # Some tools succeeded, some failed


class ToolEnum(str, PyEnum):
    """Available tools per platform."""
    DRAWINGS = "drawings"
    SPECIFICATIONS = "specifications"
    RFIS = "rfis"
    SUBMITTALS = "submittals"
    SAFETY = "safety"
    MEETINGS = "meetings"


class EncryptedString:
    """Field that encrypts/decrypts sensitive data at rest."""
    
    def __init__(self, value: str = ""):
        if not settings.encryption_key:
            raise ValueError("ENCRYPTION_KEY not configured")
        self.cipher_suite = Fernet(settings.encryption_key.encode())
        self._value = value

    def encrypt(self, plaintext: str) -> bytes:
        """Encrypt plaintext."""
        if not plaintext:
            return b""
        return self.cipher_suite.encrypt(plaintext.encode())

    def decrypt(self, ciphertext: bytes) -> str:
        """Decrypt ciphertext."""
        if not ciphertext:
            return ""
        return self.cipher_suite.decrypt(ciphertext).decode()


class Project(Base):
    """Represents a construction project on a specific platform."""
    
    __tablename__ = "projects"

    id = Column(String(36), primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    platform = Column(SQLEnum(PlatformEnum), nullable=False, index=True)
    external_project_id = Column(String(255), nullable=False)  # ID on that platform
    description = Column(Text, nullable=True)
    
    # Platform-specific identifiers
    company_id = Column(String(255), nullable=True)  # Procore
    account_id = Column(String(255), nullable=True)  # ACC / HammerTech
    hub_id = Column(String(255), nullable=True)  # ACC
    
    # URL overrides for sandbox/region
    base_url = Column(String(1024), nullable=True)
    
    # Authentication
    auth_type = Column(SQLEnum(AuthTypeEnum), nullable=False, default=AuthTypeEnum.OAUTH2_CLIENT_CREDENTIALS)
    client_id = Column(LargeBinary, nullable=True)  # Encrypted
    client_secret = Column(LargeBinary, nullable=True)  # Encrypted
    api_key = Column(LargeBinary, nullable=True)  # Encrypted for HammerTech
    
    # Token Management
    access_token = Column(LargeBinary, nullable=True)  # Encrypted
    refresh_token = Column(LargeBinary, nullable=True)  # Encrypted
    token_expires_at = Column(DateTime, nullable=True)
    
    # Sync Configuration
    enabled_tools = Column(JSON, default=list)  # List of tool names
    last_sync_at = Column(DateTime, nullable=True)
    enabled = Column(Boolean, default=True, index=True)
    
    # Metadata
    created_at = Column(DateTime, default=func.now())
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())
    
    # Relationships
    sync_history = relationship("SyncHistory", back_populates="project", cascade="all, delete-orphan")
    files = relationship("SyncedFile", back_populates="project", cascade="all, delete-orphan")
    sync_jobs = relationship("SyncJob", back_populates="project", cascade="all, delete-orphan")
    ai_reports = relationship("AIReport", back_populates="project", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<Project(id={self.id}, name={self.name}, platform={self.platform})>"

    def set_encrypted_field(self, field_name: str, value: str):
        """Set an encrypted field."""
        if not value:
            setattr(self, field_name, None)
            return
        cipher = EncryptedString()
        encrypted = cipher.encrypt(value)
        setattr(self, field_name, encrypted)

    def get_encrypted_field(self, field_name: str) -> str:
        """Get a decrypted field."""
        encrypted = getattr(self, field_name, None)
        if not encrypted:
            return ""
        cipher = EncryptedString()
        return cipher.decrypt(encrypted)


class SyncHistory(Base):
    """Tracks sync job execution and results."""
    
    __tablename__ = "sync_history"

    id = Column(String(36), primary_key=True, index=True)
    project_id = Column(String(36), ForeignKey("projects.id"), nullable=False, index=True)
    
    status = Column(SQLEnum(SyncStatusEnum), nullable=False, index=True, default=SyncStatusEnum.PENDING)
    requested_tools = Column(JSON, nullable=False)  # List of requested tools
    successful_tools = Column(JSON, default=list)  # Tools that synced successfully
    failed_tools = Column(JSON, default=list)  # Tools that failed with reasons
    
    # Statistics
    items_synced = Column(Integer, default=0)
    items_failed = Column(Integer, default=0)
    files_downloaded = Column(Integer, default=0)
    bytes_downloaded = Column(Integer, default=0)
    
    # Timing
    started_at = Column(DateTime, default=func.now())
    completed_at = Column(DateTime, nullable=True)
    duration_seconds = Column(Float, nullable=True)
    
    # Error tracking
    error_message = Column(Text, nullable=True)
    error_details = Column(JSON, nullable=True)  # Full stack trace / details
    
    # Metadata
    triggered_by = Column(String(50), default="system")  # "user", "schedule", "api", "system"
    force_sync = Column(Boolean, default=False)
    
    created_at = Column(DateTime, default=func.now())

    # Relationships
    project = relationship("Project", back_populates="sync_history")

    def __repr__(self):
        return f"<SyncHistory(id={self.id}, project_id={self.project_id}, status={self.status})>"


class SyncedFile(Base):
    """Tracks individual files downloaded during syncs.
    
    Implements robust revision handling:
    - Never overwrites files; each revision is a separate file on disk
    - is_current = True for latest revision of a logical document
    - file_checksum provides deduplication safety net
    - Supports SHA-256 checksums for integrity verification
    """
    
    __tablename__ = "synced_files"

    id = Column(String(36), primary_key=True, index=True)
    project_id = Column(String(36), ForeignKey("projects.id"), nullable=False, index=True)
    sync_history_id = Column(String(36), ForeignKey("sync_history.id"), nullable=True)
    
    tool = Column(String(50), nullable=False, index=True)  # drawing, rfi, submittal, etc.
    item_type = Column(String(50), nullable=False)  # drawing, rfi, specification, etc.
    item_id = Column(String(255), nullable=False)  # ID on platform
    item_name = Column(String(255), nullable=False)
    
    # File info
    file_path = Column(String(1024), nullable=False)  # Local Windows path, relative from DATA_ROOT
    file_size = Column(Integer, default=0)
    file_name = Column(String(255), nullable=False)
    file_checksum = Column(String(64), nullable=True)  # SHA-256 hex digest
    
    # Platform metadata
    platform_url = Column(String(1024), nullable=True)  # Original URL on platform
    external_id = Column(String(255), nullable=True, index=True)  # Platform-specific unique ID for this revision
    
    # Revision/Versioning
    revision = Column(String(50), nullable=True, index=True)  # e.g., "Rev04", "v2", "1.2"
    is_current = Column(Boolean, default=True, index=True)  # True for latest revision of this item
    external_updated_at = Column(DateTime, nullable=True)  # When the platform says item was updated
    
    # Timestamps
    downloaded_at = Column(DateTime, default=func.now())
    platform_created_at = Column(DateTime, nullable=True)
    platform_updated_at = Column(DateTime, nullable=True)
    
    # Metadata
    metadata = Column(JSON, nullable=True)  # Additional tool-specific data (full payload backup)
    created_at = Column(DateTime, default=func.now())

    # Relationships
    project = relationship("Project", back_populates="files")

    def __repr__(self):
        return f"<SyncedFile(id={self.id}, item_type={self.item_type}, file_name={self.file_name})>"


class SyncTrackingMetadata(Base):
    """Stores last sync timestamps per tool per project (for incremental sync)."""
    
    __tablename__ = "sync_tracking_metadata"

    id = Column(String(36), primary_key=True, index=True)
    project_id = Column(String(36), ForeignKey("projects.id"), nullable=False, unique=True, index=True)
    
    # Last sync timestamps per tool
    last_drawings_sync_at = Column(DateTime, nullable=True)
    last_specifications_sync_at = Column(DateTime, nullable=True)
    last_rfis_sync_at = Column(DateTime, nullable=True)
    last_submittals_sync_at = Column(DateTime, nullable=True)
    last_safety_sync_at = Column(DateTime, nullable=True)
    last_meetings_sync_at = Column(DateTime, nullable=True)
    
    # Pagination cursors (if platform requires)
    drawings_cursor = Column(String(1024), nullable=True)
    specifications_cursor = Column(String(1024), nullable=True)
    rfis_cursor = Column(String(1024), nullable=True)
    submittals_cursor = Column(String(1024), nullable=True)
    safety_cursor = Column(String(1024), nullable=True)
    meetings_cursor = Column(String(1024), nullable=True)
    
    created_at = Column(DateTime, default=func.now())
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())

    def __repr__(self):
        return f"<SyncTrackingMetadata(project_id={self.project_id})>"


class PlatformWebhook(Base):
    """Stores webhook registrations for real-time sync triggers."""
    
    __tablename__ = "platform_webhooks"

    id = Column(String(36), primary_key=True, index=True)
    project_id = Column(String(36), ForeignKey("projects.id"), nullable=False, index=True)
    
    webhook_id = Column(String(255), nullable=False)  # ID on platform
    platform = Column(SQLEnum(PlatformEnum), nullable=False)
    event_types = Column(JSON, nullable=False)  # ["drawing.updated", "rfi.created", ...]
    callback_url = Column(String(1024), nullable=False)
    
    active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=func.now())
    last_triggered_at = Column(DateTime, nullable=True)

    def __repr__(self):
        return f"<PlatformWebhook(id={self.id}, platform={self.platform})>"


class SyncJob(Base):
    """Tracks queued/scheduled background sync jobs.

    Complements `SyncHistory` by representing queueing and worker execution details.
    """

    __tablename__ = "sync_jobs"

    id = Column(String(36), primary_key=True, index=True)  # job_id
    project_id = Column(String(36), ForeignKey("projects.id"), nullable=False, index=True)
    sync_history_id = Column(String(36), ForeignKey("sync_history.id"), nullable=True, index=True)

    status = Column(SQLEnum(SyncStatusEnum), nullable=False, index=True, default=SyncStatusEnum.PENDING)
    requested_tools = Column(JSON, nullable=False, default=list)
    force_sync = Column(Boolean, default=False)
    priority = Column(Integer, default=5)
    triggered_by = Column(String(50), default="scheduler")

    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)

    # Monitoring counters
    new_revisions = Column(Integer, default=0)
    files_saved = Column(Integer, default=0)
    errors_count = Column(Integer, default=0)
    error_message = Column(Text, nullable=True)

    created_at = Column(DateTime, default=func.now())
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())

    project = relationship("Project", back_populates="sync_jobs")
    ai_reports = relationship("AIReport", back_populates="sync_job", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<SyncJob(id={self.id}, project_id={self.project_id}, status={self.status})>"


class AIReport(Base):
    """Generated AI report artifacts associated with sync jobs and projects."""

    __tablename__ = "ai_reports"

    id = Column(String(36), primary_key=True, index=True)
    project_id = Column(String(36), ForeignKey("projects.id"), nullable=False, index=True)
    sync_job_id = Column(String(36), ForeignKey("sync_jobs.id"), nullable=True, index=True)

    report_type = Column(String(64), nullable=False, default="prebid_bid_items")
    generated_by = Column(String(64), nullable=False, default="auto-sync")
    template_used = Column(String(255), nullable=False, default="Pre-Bid Finishes & Bathroom Accessories")
    file_path = Column(String(1024), nullable=True)  # legacy markdown path
    markdown_path = Column(String(1024), nullable=True)
    json_path = Column(String(1024), nullable=True)
    excel_path = Column(String(1024), nullable=True)
    json_file_path = Column(String(1024), nullable=True)  # legacy alias
    vision_used = Column(Boolean, default=False)
    vision_model = Column(String(255), nullable=True)
    vision_images_count = Column(Integer, default=0)

    created_at = Column(DateTime, default=func.now(), index=True)

    project = relationship("Project", back_populates="ai_reports")
    sync_job = relationship("SyncJob", back_populates="ai_reports")

    def __repr__(self):
        return f"<AIReport(id={self.id}, project_id={self.project_id}, report_type={self.report_type})>"
