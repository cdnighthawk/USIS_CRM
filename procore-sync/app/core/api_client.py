"""
Procore REST API client with pagination, rate limiting, and error handling.
"""
import httpx
from typing import Optional, Dict, List, Any, AsyncGenerator
from datetime import datetime
from tenacity import (
    retry,
    stop_after_attempt,
    wait_exponential,
    retry_if_exception_type,
)
from app.core.config import settings
from app.core.auth import token_manager, ProcoreAuthError
from app.core.logging_config import get_logger

logger = get_logger(__name__)


class ProcoreAPIError(Exception):
    """Raised when Procore API request fails."""
    pass


class ProcoreClient:
    """
    Async HTTP client for Procore REST API with built-in:
    - OAuth token management
    - Pagination handling
    - Rate limiting and retries
    - Structured logging
    """
    
    def __init__(self, company_id: Optional[int] = None):
        self.base_url = settings.procore_base_url
        self.company_id = company_id or settings.procore_company_id
        self.timeout = settings.sync_request_timeout
        self.max_retries = settings.sync_retry_attempts
        self.backoff_factor = settings.sync_retry_backoff
    
    async def _get_headers(self) -> Dict[str, str]:
        """Build request headers with authorization and Procore requirements."""
        token = await token_manager.ensure_valid_token()
        return {
            "Authorization": f"Bearer {token}",
            "Procore-Company-Id": str(self.company_id),
            "Content-Type": "application/json",
        }
    
    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=2, max=10),
        retry=retry_if_exception_type((httpx.HTTPError,)),
    )
    async def _request(
        self,
        method: str,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
        json: Optional[Dict[str, Any]] = None,
        **kwargs
    ) -> httpx.Response:
        """
        Make HTTP request to Procore API with automatic retry and auth handling.
        
        Args:
            method: HTTP method (GET, POST, etc.)
            endpoint: API endpoint (without base URL)
            params: Query parameters
            json: JSON body
            **kwargs: Additional httpx arguments
            
        Returns:
            httpx.Response object
            
        Raises:
            ProcoreAPIError: If request fails after retries
        """
        url = f"{self.base_url}{endpoint}"
        headers = await self._get_headers()
        
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                logger.info(f"API {method} {endpoint}", params=params)
                response = await client.request(
                    method,
                    url,
                    headers=headers,
                    params=params,
                    json=json,
                    **kwargs
                )
                
                # Log rate limit headers
                remaining = response.headers.get('X-Rate-Limit-Remaining')
                if remaining:
                    logger.info(f"Rate limit remaining: {remaining}")
                
                response.raise_for_status()
                return response
                
        except httpx.HTTPStatusError as e:
            logger.error(
                f"API request failed: {method} {endpoint}",
                status_code=e.response.status_code,
                error=e.response.text[:200]
            )
            if e.response.status_code == 401:
                # Token may be invalid, try refresh
                try:
                    await token_manager.refresh_access_token()
                    # Retry request with new token
                    raise  # Let tenacity retry
                except ProcoreAuthError:
                    raise ProcoreAPIError(f"Authentication failed: {e}")
            raise ProcoreAPIError(f"API request failed: {e}")
        except httpx.RequestError as e:
            logger.error(f"Network error: {e}")
            raise ProcoreAPIError(f"Network error: {e}")
    
    async def get(
        self,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """GET request returning JSON."""
        response = await self._request("GET", endpoint, params=params)
        return response.json()
    
    async def get_paginated(
        self,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
        page_size: int = 100,
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """
        GET request with automatic pagination handling.
        
        Yields individual items from paginated response.
        Handles per_page and page parameters.
        
        Args:
            endpoint: API endpoint
            params: Base query parameters
            page_size: Items per page (default 100, Procore max)
            
        Yields:
            Individual items from all pages
        """
        if params is None:
            params = {}
        
        params['per_page'] = page_size
        page = 1
        
        while True:
            params['page'] = page
            logger.info(f"Fetching page {page}", endpoint=endpoint)
            
            response = await self._request("GET", endpoint, params=params)
            data = response.json()
            
            if isinstance(data, list):
                items = data
            else:
                # Handle paginated response object
                items = data if isinstance(data, list) else [data]
            
            if not items:
                break
            
            for item in items:
                yield item
            
            if len(items) < page_size:
                break
            
            page += 1
    
    async def post(
        self,
        endpoint: str,
        json: Optional[Dict[str, Any]] = None,
        params: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """POST request returning JSON."""
        response = await self._request("POST", endpoint, params=params, json=json)
        return response.json()
    
    async def download_file(
        self,
        url: str,
        **kwargs
    ) -> httpx.Response:
        """
        Download file from URL with auth headers.
        
        Args:
            url: Full download URL
            **kwargs: Additional httpx arguments
            
        Returns:
            httpx.Response with file content
        """
        headers = await self._get_headers()
        
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            logger.info(f"Downloading file", url=url[:100])
            response = await client.get(url, headers=headers, **kwargs)
            response.raise_for_status()
            return response


# Global client instance
def get_client(company_id: Optional[int] = None) -> ProcoreClient:
    """Get a Procore API client instance."""
    return ProcoreClient(company_id=company_id)
