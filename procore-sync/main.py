"""
Main FastAPI application for Procore Sync Service.
"""
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import logging

from app.core.config import settings
from app.core.logging_config import setup_logging, get_logger
from app.db import init_db
from app.api.routes import router

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifecycle management."""
    # Startup
    logger.info("Procore Sync Service starting up")
    init_db()
    logger.info("Database initialized")
    yield
    # Shutdown
    logger.info("Procore Sync Service shutting down")


def create_app() -> FastAPI:
    """Create and configure FastAPI application."""
    
    # Setup logging
    setup_logging(settings.log_level)
    
    # Create FastAPI instance
    app = FastAPI(
        title="Procore Sync API",
        description="Production-ready Procore REST API sync service",
        version="1.0.0",
        lifespan=lifespan,
    )
    
    # Add CORS middleware
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],  # Restrict in production
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    
    # Include routers
    app.include_router(router)
    
    # Root endpoint
    @app.get("/")
    async def root():
        return {
            "name": "Procore Sync API",
            "version": "1.0.0",
            "docs": "/docs",
            "health": "/api/health",
        }
    
    @app.get("/api/info")
    async def api_info():
        """Get API and environment information."""
        return {
            "environment": settings.app_env,
            "debug": settings.debug,
            "storage_backend": settings.storage_backend,
            "database": settings.database_url.split('/')[-1],
        }
    
    return app


app = create_app()


if __name__ == "__main__":
    import uvicorn
    
    uvicorn.run(
        "main:app",
        host=settings.api_host,
        port=settings.api_port,
        workers=settings.api_workers,
        reload=settings.debug,
        log_level=settings.log_level.lower(),
    )
