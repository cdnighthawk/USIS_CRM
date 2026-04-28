"""
Application configuration and settings management.
Supports environment variables and .env file loading.
"""
from typing import Optional, Literal
from pydantic_settings import BaseSettings
import os


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""
    
    # Procore OAuth
    procore_client_id: str
    procore_client_secret: str
    procore_redirect_uri: str = "http://localhost:8000/api/auth/callback"
    procore_company_id: int
    procore_base_url: str = "https://api.procore.com"
    procore_access_token: Optional[str] = None
    procore_refresh_token: Optional[str] = None
    
    # Application
    app_env: str = "development"
    debug: bool = True
    log_level: str = "INFO"
    
    # Database
    database_url: str = "sqlite:///./procore_sync.db"
    
    # Storage
    storage_backend: Literal["local", "s3", "azure"] = "local"
    storage_path: str = "./downloads"
    
    # AWS S3 (if using S3 backend)
    aws_s3_bucket: Optional[str] = None
    aws_s3_region: str = "us-east-1"
    aws_access_key_id: Optional[str] = None
    aws_secret_access_key: Optional[str] = None
    
    # Sync settings
    sync_batch_size: int = 50
    sync_retry_attempts: int = 3
    sync_retry_backoff: float = 2.0
    sync_request_timeout: int = 30
    
    # API settings
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    api_workers: int = 4
    
    # Webhooks
    enable_webhooks: bool = False
    webhook_secret: Optional[str] = None
    
    # Email notifications
    smtp_enabled: bool = False
    smtp_host: Optional[str] = None
    smtp_port: int = 587
    smtp_user: Optional[str] = None
    smtp_password: Optional[str] = None
    notify_email: Optional[str] = None
    
    class Config:
        env_file = ".env"
        case_sensitive = False


# Global settings instance
settings = Settings()
