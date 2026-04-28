"""
OAuth 2.0 authentication for Procore API.
Handles token acquisition, refresh, and secure storage.
"""
import httpx
import json
from datetime import datetime, timedelta
from typing import Optional, Dict
import os
from app.core.config import settings
from app.core.logging_config import get_logger

logger = get_logger(__name__)


class ProcoreAuthError(Exception):
    """Raised when OAuth authentication fails."""
    pass


class TokenManager:
    """Manages Procore OAuth tokens with automatic refresh."""
    
    TOKEN_CACHE_FILE = ".procore_tokens.json"
    
    def __init__(self):
        self.client_id = settings.procore_client_id
        self.client_secret = settings.procore_client_secret
        self.redirect_uri = settings.procore_redirect_uri
        self.base_url = settings.procore_base_url
        self.token_url = f"{self.base_url}/oauth/token"
        self.access_token = settings.procore_access_token
        self.refresh_token = settings.procore_refresh_token
        self.token_expires_at: Optional[datetime] = None
        self._load_tokens_from_cache()
    
    def _load_tokens_from_cache(self):
        """Load tokens from cache file if available."""
        if os.path.exists(self.TOKEN_CACHE_FILE):
            try:
                with open(self.TOKEN_CACHE_FILE, 'r') as f:
                    data = json.load(f)
                    self.access_token = data.get('access_token')
                    self.refresh_token = data.get('refresh_token')
                    expires_at = data.get('expires_at')
                    if expires_at:
                        self.token_expires_at = datetime.fromisoformat(expires_at)
                    logger.info("Loaded tokens from cache")
            except Exception as e:
                logger.warning(f"Failed to load tokens from cache: {e}")
    
    def _save_tokens_to_cache(self):
        """Save tokens to cache file for persistence."""
        try:
            with open(self.TOKEN_CACHE_FILE, 'w') as f:
                data = {
                    'access_token': self.access_token,
                    'refresh_token': self.refresh_token,
                    'expires_at': self.token_expires_at.isoformat() if self.token_expires_at else None,
                }
                json.dump(data, f)
                logger.info("Saved tokens to cache")
        except Exception as e:
            logger.error(f"Failed to save tokens to cache: {e}")
    
    def get_authorization_url(self, state: Optional[str] = None) -> str:
        """
        Generate OAuth authorization URL for user approval.
        
        Args:
            state: CSRF protection state parameter
            
        Returns:
            Authorization URL to redirect user to
        """
        auth_url = f"{self.base_url}/oauth/authorize"
        params = {
            'response_type': 'code',
            'client_id': self.client_id,
            'redirect_uri': self.redirect_uri,
            'state': state or 'state_value',
        }
        from urllib.parse import urlencode
        return f"{auth_url}?{urlencode(params)}"
    
    async def exchange_code_for_token(self, code: str) -> Dict[str, str]:
        """
        Exchange authorization code for access token (Authorization Code Grant).
        
        Args:
            code: Authorization code from OAuth callback
            
        Returns:
            Dict with access_token, refresh_token, expires_in
            
        Raises:
            ProcoreAuthError: If token exchange fails
        """
        async with httpx.AsyncClient(timeout=30) as client:
            try:
                response = await client.post(
                    self.token_url,
                    data={
                        'grant_type': 'authorization_code',
                        'code': code,
                        'client_id': self.client_id,
                        'client_secret': self.client_secret,
                        'redirect_uri': self.redirect_uri,
                    }
                )
                response.raise_for_status()
                data = response.json()
                
                # Store tokens
                self.access_token = data['access_token']
                self.refresh_token = data.get('refresh_token', self.refresh_token)
                expires_in = data.get('expires_in', 3600)
                self.token_expires_at = datetime.utcnow() + timedelta(seconds=expires_in)
                
                self._save_tokens_to_cache()
                logger.info("Successfully exchanged authorization code for tokens")
                
                return {
                    'access_token': self.access_token,
                    'refresh_token': self.refresh_token,
                    'expires_in': expires_in,
                }
            except httpx.HTTPError as e:
                logger.error(f"Token exchange failed: {e}")
                raise ProcoreAuthError(f"Failed to exchange authorization code: {e}")
    
    async def get_client_credentials_token(self) -> Dict[str, str]:
        """
        Get access token using Client Credentials grant (for service-to-service).
        
        Returns:
            Dict with access_token, expires_in
            
        Raises:
            ProcoreAuthError: If token request fails
        """
        async with httpx.AsyncClient(timeout=30) as client:
            try:
                response = await client.post(
                    self.token_url,
                    data={
                        'grant_type': 'client_credentials',
                        'client_id': self.client_id,
                        'client_secret': self.client_secret,
                    }
                )
                response.raise_for_status()
                data = response.json()
                
                # Store token (no refresh token in client credentials)
                self.access_token = data['access_token']
                expires_in = data.get('expires_in', 3600)
                self.token_expires_at = datetime.utcnow() + timedelta(seconds=expires_in)
                
                self._save_tokens_to_cache()
                logger.info("Successfully obtained client credentials token")
                
                return {
                    'access_token': self.access_token,
                    'expires_in': expires_in,
                }
            except httpx.HTTPError as e:
                logger.error(f"Client credentials token request failed: {e}")
                raise ProcoreAuthError(f"Failed to get client credentials token: {e}")
    
    async def refresh_access_token(self) -> bool:
        """
        Refresh access token using refresh token.
        
        Returns:
            True if refresh successful, False if refresh token not available
            
        Raises:
            ProcoreAuthError: If refresh fails
        """
        if not self.refresh_token:
            logger.warning("No refresh token available")
            return False
        
        async with httpx.AsyncClient(timeout=30) as client:
            try:
                response = await client.post(
                    self.token_url,
                    data={
                        'grant_type': 'refresh_token',
                        'refresh_token': self.refresh_token,
                        'client_id': self.client_id,
                        'client_secret': self.client_secret,
                    }
                )
                response.raise_for_status()
                data = response.json()
                
                # Update tokens
                self.access_token = data['access_token']
                self.refresh_token = data.get('refresh_token', self.refresh_token)
                expires_in = data.get('expires_in', 3600)
                self.token_expires_at = datetime.utcnow() + timedelta(seconds=expires_in)
                
                self._save_tokens_to_cache()
                logger.info("Successfully refreshed access token")
                return True
                
            except httpx.HTTPError as e:
                logger.error(f"Token refresh failed: {e}")
                raise ProcoreAuthError(f"Failed to refresh access token: {e}")
    
    def is_token_expired(self) -> bool:
        """Check if current access token is expired."""
        if not self.token_expires_at:
            return True
        # Consider token expired if less than 5 minutes remain
        return datetime.utcnow() >= (self.token_expires_at - timedelta(minutes=5))
    
    def is_token_expiring_soon(self) -> bool:
        """Check if token is expiring within next 5 minutes."""
        if not self.token_expires_at:
            return True
        return datetime.utcnow() >= (self.token_expires_at - timedelta(minutes=5))
    
    async def ensure_valid_token(self) -> str:
        """
        Ensure we have a valid access token, refreshing if needed.
        
        Returns:
            Valid access token
            
        Raises:
            ProcoreAuthError: If token cannot be obtained/refreshed
        """
        if self.access_token and not self.is_token_expired():
            return self.access_token
        
        if self.refresh_token:
            await self.refresh_access_token()
            return self.access_token
        
        raise ProcoreAuthError("No valid access token and no refresh token available")


# Global token manager instance
token_manager = TokenManager()
