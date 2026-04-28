"""
API token authentication manager for HammerTech.
HammerTech uses Bearer token-based authentication (not OAuth).
"""
from typing import Optional, Dict, Any
from datetime import datetime
import httpx
from app.core.config import settings
from app.core.logging_config import get_logger
from app.db.models import Project

logger = get_logger(__name__)


class HammertechAuthManager:
    """Manages API token authentication with HammerTech."""

    def __init__(self):
        self.api_key = settings.hammertech_api_key
        self.api_base = settings.hammertech_api_base_url
        self.account_id = settings.hammertech_account_id

    def get_auth_headers(self, api_key: Optional[str] = None) -> Dict[str, str]:
        """
        Get HTTP headers for authentication.
        HammerTech uses Bearer token in Authorization header.
        """
        key = api_key or self.api_key
        if not key:
            raise ValueError("HammerTech API key not configured")
        
        return {
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        }

    async def validate_token(self, api_key: str) -> bool:
        """
        Validate that an API key is valid by calling a safe endpoint.
        """
        try:
            headers = self.get_auth_headers(api_key)
            async with httpx.AsyncClient() as client:
                # Try to fetch account info
                response = await client.get(
                    f"{self.api_base}/accounts",
                    headers=headers,
                    timeout=10,
                )
                
                if response.status_code == 200:
                    logger.info("HammerTech API key validated")
                    return True
                else:
                    logger.warning(
                        "HammerTech API key validation failed",
                        status=response.status_code
                    )
                    return False
        except Exception as e:
            logger.error("HammerTech token validation error", error=str(e))
            return False

    def save_token_to_project(self, project: Project, api_key: str):
        """
        Save API key to project (encrypted).
        """
        project.set_encrypted_field("api_key", api_key)
        logger.info("HammerTech API key saved to project", project_id=project.id)

    def get_token_from_project(self, project: Project) -> str:
        """
        Get decrypted API key from project.
        """
        return project.get_encrypted_field("api_key")

    async def get_project_info(self, project: Project) -> Dict[str, Any]:
        """
        Fetch project information from HammerTech.
        """
        api_key = self.get_token_from_project(project)
        headers = self.get_auth_headers(api_key)
        
        logger.info(
            "Fetching HammerTech project info",
            project_id=project.external_project_id
        )
        
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"{self.api_base}/projects/{project.external_project_id}",
                headers=headers,
            )
            response.raise_for_status()
            return response.json()

    async def get_observations(
        self,
        project: Project,
        skip: int = 0,
        limit: int = 100,
        filters: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Fetch safety observations from HammerTech.
        """
        api_key = self.get_token_from_project(project)
        headers = self.get_auth_headers(api_key)
        
        params = {
            "skip": skip,
            "limit": limit,
        }
        
        if filters:
            params.update(filters)
        
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"{self.api_base}/projects/{project.external_project_id}/observations",
                headers=headers,
                params=params,
            )
            response.raise_for_status()
            return response.json()

    async def get_incidents(
        self,
        project: Project,
        skip: int = 0,
        limit: int = 100,
    ) -> Dict[str, Any]:
        """
        Fetch safety incidents from HammerTech.
        """
        api_key = self.get_token_from_project(project)
        headers = self.get_auth_headers(api_key)
        
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"{self.api_base}/projects/{project.external_project_id}/incidents",
                headers=headers,
                params={"skip": skip, "limit": limit},
            )
            response.raise_for_status()
            return response.json()

    async def get_inspections(
        self,
        project: Project,
        skip: int = 0,
        limit: int = 100,
    ) -> Dict[str, Any]:
        """
        Fetch quality inspections from HammerTech.
        """
        api_key = self.get_token_from_project(project)
        headers = self.get_auth_headers(api_key)
        
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"{self.api_base}/projects/{project.external_project_id}/inspections",
                headers=headers,
                params={"skip": skip, "limit": limit},
            )
            response.raise_for_status()
            return response.json()
