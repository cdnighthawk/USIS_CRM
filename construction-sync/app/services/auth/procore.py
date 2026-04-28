"""
OAuth2 authentication manager for Procore.
Handles token exchange, refresh, and secure storage.
"""
from typing import Optional, Dict, Any
from datetime import datetime, timedelta
import json
from pathlib import Path
import httpx
from app.core.config import settings
from app.core.logging_config import get_logger
from app.db.models import Project, EncryptedString

logger = get_logger(__name__)


class ProcoreAuthManager:
    """Manages OAuth2 authentication with Procore."""

    TOKEN_CACHE_FILE = ".procore_tokens.json"

    def __init__(self):
        self.client_id = settings.procore_client_id
        self.client_secret = settings.procore_client_secret
        self.redirect_uri = settings.procore_redirect_uri
        self.token_url = settings.procore_oauth_token_url
        self.api_base = settings.procore_api_base_url
        self.token_buffer = timedelta(minutes=5)  # Refresh 5 min before expiry

    def get_authorization_url(self, state: str) -> str:
        """
        Generate OAuth authorization URL for user approval.
        User redirects to this URL to grant access.
        """
        params = {
            "client_id": self.client_id,
            "response_type": "code",
            "redirect_uri": self.redirect_uri,
            "state": state,
        }
        query_string = "&".join(f"{k}={v}" for k, v in params.items())
        return f"https://login.procore.com/oauth/authorize?{query_string}"

    async def exchange_code_for_token(self, code: str) -> Dict[str, Any]:
        """
        Exchange authorization code for access token.
        """
        logger.info("Exchanging authorization code for token")
        
        async with httpx.AsyncClient() as client:
            response = await client.post(
                self.token_url,
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                    "redirect_uri": self.redirect_uri,
                },
            )
            response.raise_for_status()
            return response.json()

    async def get_client_credentials_token(self, company_id: str) -> Dict[str, Any]:
        """
        Get token using Client Credentials grant (service account).
        This is the preferred method for automated syncs.
        """
        logger.info("Getting client credentials token", company_id=company_id)
        
        async with httpx.AsyncClient() as client:
            response = await client.post(
                self.token_url,
                data={
                    "grant_type": "client_credentials",
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                },
            )
            response.raise_for_status()
            token_data = response.json()
            # Procore tokens expire in 90 minutes
            token_data["company_id"] = company_id
            return token_data

    async def refresh_access_token(self, refresh_token: str) -> Dict[str, Any]:
        """
        Refresh an expired access token using refresh token.
        """
        logger.info("Refreshing access token")
        
        async with httpx.AsyncClient() as client:
            response = await client.post(
                self.token_url,
                data={
                    "grant_type": "refresh_token",
                    "refresh_token": refresh_token,
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                },
            )
            response.raise_for_status()
            return response.json()

    def is_token_expired(self, token_data: Dict[str, Any]) -> bool:
        """Check if token is expired or about to expire."""
        if not token_data or "expires_in" not in token_data:
            return True
        
        # For client credentials, calculate expiration from current time
        issued_at = token_data.get("issued_at", datetime.now().isoformat())
        expires_in = token_data.get("expires_in", 0)  # in seconds
        
        if isinstance(issued_at, str):
            issued_at = datetime.fromisoformat(issued_at.replace("Z", "+00:00"))
        
        expiration = issued_at + timedelta(seconds=expires_in)
        return datetime.now() > (expiration - self.token_buffer)

    def save_token_to_project(self, project: Project, token_data: Dict[str, Any]):
        """
        Save token data to project (encrypted).
        """
        if "access_token" in token_data:
            project.set_encrypted_field("access_token", token_data["access_token"])
        
        if "refresh_token" in token_data:
            project.set_encrypted_field("refresh_token", token_data["refresh_token"])
        
        if "expires_in" in token_data:
            expires_in_seconds = token_data["expires_in"]
            project.token_expires_at = datetime.now() + timedelta(seconds=expires_in_seconds)
        
        logger.info("Token saved to project", project_id=project.id)

    def get_token_from_project(self, project: Project) -> str:
        """
        Get decrypted access token from project.
        """
        return project.get_encrypted_field("access_token")
