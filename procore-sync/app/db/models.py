"""
Database models for tracking Procore sync state and metadata.
"""
from sqlalchemy import Column, Integer, String, DateTime, JSON, Boolean, Float, ForeignKey, create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, relationship
from datetime import datetime
import json

Base = declarative_base()


class ProcoreProject(Base):
    """Track Procore projects and their sync state."""
    __tablename__ = "procore_projects"
    
    id = Column(Integer, primary_key=True)
    procore_project_id = Column(Integer, unique=True, nullable=False)
    name = Column(String(255), nullable=False)
    company_id = Column(Integer, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationships
    sync_history = relationship("SyncHistory", back_populates="project", cascade="all, delete-orphan")
    drawings = relationship("Drawing", back_populates="project", cascade="all, delete-orphan")
    specifications = relationship("Specification", back_populates="project", cascade="all, delete-orphan")
    rfis = relationship("RFI", back_populates="project", cascade="all, delete-orphan")
    submittals = relationship("Submittal", back_populates="project", cascade="all, delete-orphan")


class SyncHistory(Base):
    """Track sync attempts and status per project/tool."""
    __tablename__ = "sync_history"
    
    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("procore_projects.id"), nullable=False)
    tool_type = Column(String(50), nullable=False)  # drawings, specifications, rfis, submittals
    started_at = Column(DateTime, default=datetime.utcnow)
    completed_at = Column(DateTime, nullable=True)
    status = Column(String(20), default="pending")  # pending, in_progress, success, failed
    items_processed = Column(Integer, default=0)
    items_failed = Column(Integer, default=0)
    error_message = Column(String(1000), nullable=True)
    metadata = Column(JSON, nullable=True)  # Extra data like pagination info
    
    # Relationship
    project = relationship("ProcoreProject", back_populates="sync_history")


class Drawing(Base):
    """Track downloaded drawings and their revisions."""
    __tablename__ = "drawings"
    
    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("procore_projects.id"), nullable=False)
    procore_drawing_id = Column(Integer, nullable=False)
    number = Column(String(100), nullable=False)
    title = Column(String(255), nullable=True)
    revision_number = Column(Integer, default=0)
    current_revision_id = Column(Integer, nullable=True)
    pdf_url = Column(String(2000), nullable=True)
    local_path = Column(String(500), nullable=True)
    checksum = Column(String(64), nullable=True)  # SHA-256 for change detection
    status = Column(String(20), default="pending")  # pending, downloading, success, failed
    downloaded_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, nullable=True)
    procore_updated_at = Column(DateTime, nullable=True)
    metadata = Column(JSON, nullable=True)  # Store Procore metadata
    
    # Relationship
    project = relationship("ProcoreProject", back_populates="drawings")


class Specification(Base):
    """Track downloaded specifications/sections."""
    __tablename__ = "specifications"
    
    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("procore_projects.id"), nullable=False)
    procore_spec_id = Column(Integer, nullable=False)
    division_number = Column(String(10), nullable=True)
    division_title = Column(String(255), nullable=True)
    section_number = Column(String(20), nullable=False)
    section_title = Column(String(255), nullable=True)
    pdf_url = Column(String(2000), nullable=True)
    local_path = Column(String(500), nullable=True)
    checksum = Column(String(64), nullable=True)
    status = Column(String(20), default="pending")
    downloaded_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, nullable=True)
    procore_updated_at = Column(DateTime, nullable=True)
    metadata = Column(JSON, nullable=True)
    
    # Relationship
    project = relationship("ProcoreProject", back_populates="specifications")


class RFI(Base):
    """Track RFIs and their attachments."""
    __tablename__ = "rfis"
    
    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("procore_projects.id"), nullable=False)
    procore_rfi_id = Column(Integer, nullable=False)
    number = Column(String(50), nullable=False)
    subject = Column(String(255), nullable=True)
    status_code = Column(String(20), nullable=True)
    summary_pdf_url = Column(String(2000), nullable=True)
    summary_pdf_path = Column(String(500), nullable=True)
    local_path = Column(String(500), nullable=True)  # Folder containing all RFI files
    status = Column(String(20), default="pending")
    downloaded_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, nullable=True)
    procore_updated_at = Column(DateTime, nullable=True)
    metadata = Column(JSON, nullable=True)
    
    # Relationship
    project = relationship("ProcoreProject", back_populates="rfis")
    attachments = relationship("RFIAttachment", back_populates="rfi", cascade="all, delete-orphan")


class RFIAttachment(Base):
    """Track individual RFI attachments."""
    __tablename__ = "rfi_attachments"
    
    id = Column(Integer, primary_key=True)
    rfi_id = Column(Integer, ForeignKey("rfis.id"), nullable=False)
    procore_attachment_id = Column(Integer, nullable=False)
    filename = Column(String(500), nullable=False)
    file_size = Column(Integer, nullable=True)
    download_url = Column(String(2000), nullable=False)
    local_path = Column(String(500), nullable=True)
    checksum = Column(String(64), nullable=True)
    status = Column(String(20), default="pending")
    downloaded_at = Column(DateTime, nullable=True)
    metadata = Column(JSON, nullable=True)
    
    # Relationship
    rfi = relationship("RFI", back_populates="attachments")


class Submittal(Base):
    """Track submittals and their attachments."""
    __tablename__ = "submittals"
    
    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("procore_projects.id"), nullable=False)
    procore_submittal_id = Column(Integer, nullable=False)
    number = Column(String(50), nullable=False)
    title = Column(String(255), nullable=True)
    status_code = Column(String(20), nullable=True)
    local_path = Column(String(500), nullable=True)  # Folder containing all submittal files
    status = Column(String(20), default="pending")
    downloaded_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, nullable=True)
    procore_updated_at = Column(DateTime, nullable=True)
    metadata = Column(JSON, nullable=True)
    
    # Relationship
    project = relationship("ProcoreProject", back_populates="submittals")
    attachments = relationship("SubmittalAttachment", back_populates="submittal", cascade="all, delete-orphan")


class SubmittalAttachment(Base):
    """Track individual submittal attachments with markup support."""
    __tablename__ = "submittal_attachments"
    
    id = Column(Integer, primary_key=True)
    submittal_id = Column(Integer, ForeignKey("submittals.id"), nullable=False)
    procore_attachment_id = Column(Integer, nullable=False)
    filename = Column(String(500), nullable=False)
    file_size = Column(Integer, nullable=True)
    download_url = Column(String(2000), nullable=False)
    markup_url = Column(String(2000), nullable=True)  # Marked-up version if available
    local_path = Column(String(500), nullable=True)
    markup_path = Column(String(500), nullable=True)
    checksum = Column(String(64), nullable=True)
    status = Column(String(20), default="pending")
    downloaded_at = Column(DateTime, nullable=True)
    metadata = Column(JSON, nullable=True)
    
    # Relationship
    submittal = relationship("Submittal", back_populates="attachments")


class SyncTrackingMetadata(Base):
    """Store last sync timestamps and state per project/tool."""
    __tablename__ = "sync_tracking_metadata"
    
    id = Column(Integer, primary_key=True)
    project_id = Column(Integer, ForeignKey("procore_projects.id"), nullable=False, unique=True)
    last_drawings_sync = Column(DateTime, nullable=True)
    last_specifications_sync = Column(DateTime, nullable=True)
    last_rfis_sync = Column(DateTime, nullable=True)
    last_submittals_sync = Column(DateTime, nullable=True)
    last_sync_full = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
