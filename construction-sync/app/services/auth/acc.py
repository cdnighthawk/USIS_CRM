"""
OAuth2 authentication manager for Autodesk Construction Cloud (ACC).
Handles Autodesk Platform Services (APS) OAuth2 with 2-legged and 3-legged flows.
"""
from typing import Optional, Dict, Any, List
from datetime import datetime, timedelta
import httpx
import json
from app.core.config import settings
from app.core.logging_config import get_logger
from app.db.models import Project

logger = get_logger(__name__)


class AccAuthManager:
    """Manages OAuth2 authentication with Autodesk ACC/APS."""

    def __init__(self):
        self.client_id = settings.autodesk_client_id
        self.client_secret = settings.autodesk_client_secret
        self.redirect_uri = settings.autodesk_redirect_uri
        self.auth_endpoint = settings.autodesk_auth_endpoint
        self.token_endpoint = settings.autodesk_token_endpoint
        self.api_base = settings.autodesk_api_base_url
        self.token_buffer = timedelta(minutes=5)

    def get_authorization_url(
        self,
        state: str,
        scopes: Optional[List[str]] = None,
    ) -> str:
        """
        Generate OAuth authorization URL for 3-legged flow.
        Scopes: data:read, data:create, etc.
        """
        scopes = scopes or [
            "data:read",
            "data:create",
            "bucket:create",
            "bucket:read",
        ]
        
        params = {
            "client_id": self.client_id,
            "response_type": "code",
            "redirect_uri": self.redirect_uri,
            "scope": " ".join(scopes),
            "state": state,
        }
        
        query_string = "&".join(f"{k}={v}" for k, v in params.items())
        return f"{self.auth_endpoint}?{query_string}"

    async def exchange_code_for_token(self, code: str) -> Dict[str, Any]:
        """
        Exchange authorization code for access token (3-legged flow).
        """
        logger.info("Exchanging authorization code for Autodesk token")
        
        async with httpx.AsyncClient() as client:
            response = await client.post(
                self.token_endpoint,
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

    async def get_two_legged_token(self, scopes: Optional[List[str]] = None) -> Dict[str, Any]:
        """
        Get token using 2-legged OAuth (service account / client credentials).
        This is for automated syncs without user interaction.
        """
        scopes = scopes or ["data:read", "data:create"]
        
        logger.info("Getting 2-legged Autodesk token", scopes=scopes)
        
        async with httpx.AsyncClient() as client:
            response = await client.post(
                self.token_endpoint,
                data={
                    "grant_type": "client_credentials",
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                    "scope": " ".join(scopes),
                },
            )
            response.raise_for_status()
            return response.json()

    async def refresh_access_token(self, refresh_token: str) -> Dict[str, Any]:
        """
        Refresh an expired access token using refresh token (3-legged).
        """
        logger.info("Refreshing Autodesk access token")
        
        async with httpx.AsyncClient() as client:
            response = await client.post(
                self.token_endpoint,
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
        
        # Autodesk tokens have expires_in in seconds
        expires_in = token_data.get("expires_in", 0)
        expires_at = datetime.now() + timedelta(seconds=expires_in)
        
        return datetime.now() > (expires_at - self.token_buffer)

    def save_token_to_project(self, project: Project, token_data: Dict[str, Any]):
        """Save token data to project (encrypted)."""
        if "access_token" in token_data:
            project.set_encrypted_field("access_token", token_data["access_token"])
        
        if "refresh_token" in token_data:
            project.set_encrypted_field("refresh_token", token_data["refresh_token"])
        
        if "expires_in" in token_data:
            expires_in_seconds = token_data["expires_in"]
            project.token_expires_at = datetime.now() + timedelta(seconds=expires_in_seconds)
        
        logger.info("Token saved to Autodesk project", project_id=project.id)

    def get_token_from_project(self, project: Project) -> str:
        """Get decrypted access token from project."""
        return project.get_encrypted_field("access_token")

    async def validate_token(self, token: str) -> bool:
        """Validate that a token is still valid."""
        try:
            async with httpx.AsyncClient() as client:
                # Try to fetch user info - if successful, token is valid
                response = await client.get(
                    f"{self.api_base}/userprofile/v1/users/@me",
                    headers={"Authorization": f"Bearer {token}"},
                    timeout=10,
                )
                return response.status_code == 200
        except Exception as e:
            logger.warning("Token validation error", error=str(e))
            return False
