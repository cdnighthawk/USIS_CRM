"""
Main FastAPI application entry point.
Initializes the application, middleware, database, and routes.
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from app.core.config import settings
from app.core.logging_config import configure_logging, get_logger
from app.db.session import init_db
from app.api.routes import router as api_router
from app.jobs.scheduler import get_sync_scheduler

# Configure logging
configure_logging()
logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Lifespan context manager for startup and shutdown events.
    """
    # Startup
    logger.info("Starting Multi-Platform Construction Sync Service")
    init_db()
    logger.info("Database initialized")

    scheduler = get_sync_scheduler()
    await scheduler.start()
    logger.info("Background sync scheduler initialized")
    
    yield
    
    # Shutdown
    await scheduler.shutdown()
    logger.info("Background sync scheduler stopped")
    logger.info("Shutting down Multi-Platform Construction Sync Service")


# Create FastAPI app
app = FastAPI(
    title="Multi-Platform Construction Sync Service",
    description="Automatically syncs and downloads documents from Procore, Autodesk ACC, and HammerTech",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, restrict to specific origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API routes
app.include_router(api_router)


# Root endpoint
@app.get("/")
async def root():
    """Root endpoint with API information."""
    return {
        "name": "Multi-Platform Construction Sync Service",
        "version": "1.0.0",
        "status": "running",
        "docs": "/docs",
        "platforms": ["procore", "acc", "hammertech"],
    }


@app.get("/api")
async def api_root():
    """API root with endpoint listing."""
    return {
        "version": "1.0.0",
        "endpoints": {
            "projects": {
                "POST /api/projects": "Create a new project",
                "GET /api/projects": "List projects",
                "GET /api/projects/{id}": "Get project details",
                "PUT /api/projects/{id}": "Update project",
                "DELETE /api/projects/{id}": "Delete project",
            },
            "sync": {
                "POST /api/sync": "Queue sync by default; use sync_now/immediate for direct execution",
                "GET /api/sync/{sync_id}": "Get sync status",
                "GET /api/sync/{sync_id}/status": "Get sync status (alias)",
                "GET /api/projects/{id}/sync-status": "Get project sync history",
                "GET /api/reports/{report_id}": "View generated AI report artifact",
                "GET /api/reports/{report_id}/download": "Download generated AI report Excel artifact",
            },
            "health": {
                "GET /api/health": "Health check",
                "GET /api/health/sync-workers": "Scheduler/worker queue health",
                "GET /api/info": "API info",
            },
        },
    }


if __name__ == "__main__":
    import uvicorn
    
    uvicorn.run(
        app,
        host=settings.api_host,
        port=settings.api_port,
        log_level=settings.log_level.lower(),
    )
