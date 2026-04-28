"""
Configuration management using Pydantic Settings.
Loads environment variables and provides typed access to all configuration.
"""
from typing import Literal
from pydantic_settings import BaseSettings
from pydantic import Field
import os


class Settings(BaseSettings):
    """Application configuration."""

    # Database
    database_url: str = Field(default="sqlite:///./construction_sync.db", alias="DATABASE_URL")
    database_pool_size: int = Field(default=20, alias="DATABASE_POOL_SIZE")
    database_echo: bool = Field(default=False, alias="DATABASE_ECHO")

    # API & Server
    api_host: str = Field(default="0.0.0.0", alias="API_HOST")
    api_port: int = Field(default=8000, alias="API_PORT")
    api_debug: bool = Field(default=False, alias="API_DEBUG")
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")

    # Security
    secret_key: str = Field(default="change-this-key-in-production", alias="SECRET_KEY")
    algorithm: str = Field(default="HS256", alias="ALGORITHM")
    access_token_expire_minutes: int = Field(default=480, alias="ACCESS_TOKEN_EXPIRE_MINUTES")
    encryption_key: str = Field(default="", alias="ENCRYPTION_KEY")

    # Storage - Strict Local-Only Windows Server
    # D:\Website files is the ONLY supported path (no S3 unless explicitly enabled)
    # Windows long paths must be enabled: (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem').LongPathsEnabled
    data_root: str = Field(default=r"D:\Website files", alias="DATA_ROOT")
    storage_backend: Literal["local"] = Field(default="local", alias="STORAGE_BACKEND")  # Only "local" supported
    storage_s3_enabled: bool = Field(default=False, alias="STORAGE_S3_ENABLED")  # S3 disabled by default
    
    # DEPRECATED (ignore if set)
    storage_local_path: str = Field(default="", alias="STORAGE_LOCAL_PATH")
    storage_s3_bucket: str = Field(default="", alias="STORAGE_S3_BUCKET")
    storage_s3_region: str = Field(default="us-east-1", alias="STORAGE_S3_REGION")
    aws_access_key_id: str = Field(default="", alias="AWS_ACCESS_KEY_ID")
    aws_secret_access_key: str = Field(default="", alias="AWS_SECRET_ACCESS_KEY")

    # Procore
    procore_client_id: str = Field(default="", alias="PROCORE_CLIENT_ID")
    procore_client_secret: str = Field(default="", alias="PROCORE_CLIENT_SECRET")
    procore_redirect_uri: str = Field(default="http://localhost:8000/api/auth/procore/callback", alias="PROCORE_REDIRECT_URI")
    procore_api_base_url: str = Field(default="https://api.procore.com", alias="PROCORE_API_BASE_URL")
    procore_oauth_token_url: str = Field(default="https://login.procore.com/oauth/token", alias="PROCORE_OAUTH_TOKEN_URL")

    # Autodesk ACC
    autodesk_client_id: str = Field(default="", alias="AUTODESK_CLIENT_ID")
    autodesk_client_secret: str = Field(default="", alias="AUTODESK_CLIENT_SECRET")
    autodesk_redirect_uri: str = Field(default="http://localhost:8000/api/auth/acc/callback", alias="AUTODESK_REDIRECT_URI")
    autodesk_api_base_url: str = Field(default="https://developer.api.autodesk.com", alias="AUTODESK_API_BASE_URL")
    autodesk_auth_endpoint: str = Field(default="https://developer.api.autodesk.com/authentication/v2/authorize", alias="AUTODESK_AUTH_ENDPOINT")
    autodesk_token_endpoint: str = Field(default="https://developer.api.autodesk.com/authentication/v2/token", alias="AUTODESK_TOKEN_ENDPOINT")

    # HammerTech
    hammertech_api_key: str = Field(default="", alias="HAMMERTECH_API_KEY")
    hammertech_api_base_url: str = Field(default="https://api.hammertechglobal.com/v1", alias="HAMMERTECH_API_BASE_URL")
    hammertech_account_id: str = Field(default="", alias="HAMMERTECH_ACCOUNT_ID")

    # Sync Jobs
    enable_background_scheduler: bool = Field(default=True, alias="ENABLE_BACKGROUND_SCHEDULER")
    sync_interval_minutes: int = Field(default=60, alias="SYNC_INTERVAL_MINUTES")
    max_concurrent_syncs: int = Field(default=3, alias="MAX_CONCURRENT_SYNCS")
    auto_run_prebid_after_sync: bool = Field(default=True, alias="AUTO_RUN_PREBID_AFTER_SYNC")
    auto_run_with_vision: bool = Field(default=False, alias="AUTO_RUN_WITH_VISION")
    grok_vision_model: str = Field(default="grok-4.1-vision", alias="GROK_VISION_MODEL")

    # Backward-compatible sync config
    sync_schedule_enabled: bool = Field(default=True, alias="SYNC_SCHEDULE_ENABLED")
    sync_schedule_interval_minutes: int = Field(default=60, alias="SYNC_SCHEDULE_INTERVAL_MINUTES")
    sync_retry_attempts: int = Field(default=3, alias="SYNC_RETRY_ATTEMPTS")
    sync_retry_backoff_seconds: int = Field(default=5, alias="SYNC_RETRY_BACKOFF_SECONDS")
    sync_max_concurrent_projects: int = Field(default=5, alias="SYNC_MAX_CONCURRENT_PROJECTS")
    sync_timeout_seconds: int = Field(default=300, alias="SYNC_TIMEOUT_SECONDS")
    sync_chunk_size: int = Field(default=100, alias="SYNC_CHUNK_SIZE")
    sync_page_size: int = Field(default=100, alias="SYNC_PAGE_SIZE")

    # Rate Limiting
    rate_limit_requests_per_second: float = Field(default=10, alias="RATE_LIMIT_REQUESTS_PER_SECOND")
    rate_limit_burst_size: int = Field(default=20, alias="RATE_LIMIT_BURST_SIZE")

    # Logging
    log_file_path: str = Field(default="./logs/construction_sync.log", alias="LOG_FILE_PATH")
    log_json_format: bool = Field(default=True, alias="LOG_JSON_FORMAT")
    log_context_enabled: bool = Field(default=True, alias="LOG_CONTEXT_ENABLED")

    # External Services
    sentry_dsn: str = Field(default="", alias="SENTRY_DSN")
    datadog_api_key: str = Field(default="", alias="DATADOG_API_KEY")
    honeycomb_api_key: str = Field(default="", alias="HONEYCOMB_API_KEY")

    class Config:
        env_file = ".env"
        case_sensitive = False

    @property
    def is_production(self) -> bool:
        """Check if running in production."""
        return not self.api_debug

    @property
    def database_is_postgresql(self) -> bool:
        """Check if using PostgreSQL."""
        return "postgresql" in self.database_url.lower()

    @property
    def database_is_sqlite(self) -> bool:
        """Check if using SQLite."""
        return "sqlite" in self.database_url.lower()

    @property
    def scheduler_enabled(self) -> bool:
        """Unified flag for enabling background scheduler."""
        return bool(self.enable_background_scheduler and self.sync_schedule_enabled)

    @property
    def scheduler_interval_minutes(self) -> int:
        """Unified scheduler interval (minutes)."""
        return int(self.sync_interval_minutes or self.sync_schedule_interval_minutes or 60)

    @property
    def scheduler_max_concurrent_syncs(self) -> int:
        """Unified max concurrent syncs for scheduler worker pool."""
        return int(self.max_concurrent_syncs or self.sync_max_concurrent_projects or 3)


# Load settings from environment
settings = Settings()
