"""
HTTP client for async requests to construction platforms.
Handles pagination, retries, rate limiting, and token management.
"""
import httpx
from typing import Dict, List, Any, AsyncGenerator, Optional
from datetime import datetime, timedelta
import asyncio
from tenacity import retry, stop_after_attempt, wait_exponential
from app.core.logging_config import get_logger

logger = get_logger(__name__)


class PlatformHttpClient:
    """
    Async HTTP client for platform APIs.
    Handles rate limiting, retries, and pagination.
    """

    def __init__(
        self,
        base_url: str,
        access_token: Optional[str] = None,
        headers: Optional[Dict[str, str]] = None,
        timeout: int = 300,
        max_retries: int = 3,
    ):
        self.base_url = base_url.rstrip("/")
        self.access_token = access_token
        self.timeout = timeout
        self.max_retries = max_retries
        
        # Default headers
        self.headers = headers or {}
        self.headers["User-Agent"] = "ConstructionSync/1.0"
        
        # Token header
        if access_token:
            self._add_auth_header()

        # Rate limiting
        self.rate_limit_reset = datetime.now()
        self.rate_limit_remaining = 100

    def _add_auth_header(self):
        """Add authorization header (Bearer token)."""
        if self.access_token:
            self.headers["Authorization"] = f"Bearer {self.access_token}"

    def set_access_token(self, token: str):
        """Update access token and refresh headers."""
        self.access_token = token
        self._add_auth_header()

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=2, max=10),
        reraise=True,
    )
    async def get(
        self,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
        headers: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        """GET request with retry logic."""
        url = f"{self.base_url}/{endpoint.lstrip('/')}"
        merged_headers = {**self.headers, **(headers or {})}
        
        logger.info("HTTP GET", url=url, params=params)
        
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            response = await client.get(url, params=params, headers=merged_headers)
            response.raise_for_status()
            return response.json()

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=2, max=10),
        reraise=True,
    )
    async def post(
        self,
        endpoint: str,
        json: Optional[Dict[str, Any]] = None,
        data: Optional[Dict[str, Any]] = None,
        headers: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        """POST request with retry logic."""
        url = f"{self.base_url}/{endpoint.lstrip('/')}"
        merged_headers = {**self.headers, **(headers or {})}
        
        logger.info("HTTP POST", url=url)
        
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            response = await client.post(
                url, json=json, data=data, headers=merged_headers
            )
            response.raise_for_status()
            
            # Handle responses that might not be JSON
            if response.headers.get("content-type", "").startswith("application/json"):
                return response.json()
            return {"status": response.status_code, "content": response.text}

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=2, max=10),
        reraise=True,
    )
    async def patch(
        self,
        endpoint: str,
        json: Optional[Dict[str, Any]] = None,
        headers: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        """PATCH request with retry logic."""
        url = f"{self.base_url}/{endpoint.lstrip('/')}"
        merged_headers = {**self.headers, **(headers or {})}
        
        logger.info("HTTP PATCH", url=url)
        
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            response = await client.patch(url, json=json, headers=merged_headers)
            response.raise_for_status()
            return response.json()

    async def download_file(
        self,
        url: str,
        output_path: str,
        chunk_size: int = 8192,
    ) -> int:
        """Download file and return bytes downloaded."""
        logger.info("Downloading file", url=url, output_path=output_path)
        
        bytes_downloaded = 0
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            async with client.stream("GET", url, headers=self.headers) as response:
                response.raise_for_status()
                with open(output_path, "wb") as f:
                    async for chunk in response.aiter_bytes(chunk_size=chunk_size):
                        f.write(chunk)
                        bytes_downloaded += len(chunk)
        
        logger.info("File downloaded", bytes=bytes_downloaded)
        return bytes_downloaded

    async def get_paginated(
        self,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
        page_size: int = 100,
        max_pages: Optional[int] = None,
    ) -> AsyncGenerator[Dict[str, Any], None]:
        """
        Fetch paginated data from API.
        Handles different pagination styles (offset, cursor, page).
        """
        params = params or {}
        params["per_page"] = page_size
        
        page_num = 0
        while True:
            if max_pages and page_num >= max_pages:
                break
            
            params["page"] = page_num + 1
            logger.info("Fetching page", endpoint=endpoint, page=page_num + 1)
            
            try:
                data = await self.get(endpoint, params=params)
                
                # Handle different response formats
                if isinstance(data, dict):
                    items = data.get("data", [])
                    if not isinstance(items, list):
                        items = [data]
                elif isinstance(data, list):
                    items = data
                else:
                    items = []
                
                if not items:
                    break
                
                for item in items:
                    yield item
                
                # Check if there are more pages
                if len(items) < page_size:
                    break
                
                page_num += 1
            except Exception as e:
                logger.error("Error fetching page", endpoint=endpoint, page=page_num + 1, error=str(e))
                break

    def handle_rate_limit(self, response_headers: Dict[str, str]):
        """Handle rate limit headers from response."""
        if "x-ratelimit-reset" in response_headers:
            reset_time = int(response_headers["x-ratelimit-reset"])
            self.rate_limit_reset = datetime.fromtimestamp(reset_time)
        
        if "x-ratelimit-remaining" in response_headers:
            self.rate_limit_remaining = int(response_headers["x-ratelimit-remaining"])
        
        if self.rate_limit_remaining < 10:
            wait_seconds = (self.rate_limit_reset - datetime.now()).total_seconds()
            if wait_seconds > 0:
                logger.warning("Rate limit approaching, waiting", seconds=wait_seconds)
