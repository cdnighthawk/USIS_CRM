"""
Main API endpoints for Procore sync service.
"""
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks, Query
from sqlalchemy.orm import Session
from datetime import datetime
import uuid
from typing import Optional, List

from app.api.schemas import (
    SyncRequest,
    SyncResponse,
    SyncStatusResponse,
    SyncStatusItem,
    AuthCallbackRequest,
    AuthCallbackResponse,
)
from app.db import get_db, ProcoreProject, SyncHistory, SyncTrackingMetadata
from app.core.logging_config import get_logger
from app.core.auth import token_manager, ProcoreAuthError
from app.sync import DrawingsSync, SpecificationsSync, RFIsSync, SubmittalsSync
from app.db.session import get_session

logger = get_logger(__name__)

router = APIRouter(prefix="/api", tags=["sync"])

# In-memory sync job tracking (in production, use database)
sync_jobs = {}


@router.get("/auth/authorize", response_model=dict)
async def get_auth_url():
    """Get OAuth authorization URL."""
    url = token_manager.get_authorization_url()
    return {
        "authorization_url": url,
        "instructions": "Visit this URL to authorize Procore access",
    }


@router.post("/auth/callback", response_model=AuthCallbackResponse)
async def oauth_callback(request: AuthCallbackRequest) -> AuthCallbackResponse:
    """Handle OAuth callback with authorization code."""
    try:
        result = await token_manager.exchange_code_for_token(request.code)
        return AuthCallbackResponse(
            success=True,
            message="Successfully authenticated with Procore",
            expires_in=result.get('expires_in'),
        )
    except ProcoreAuthError as e:
        logger.error(f"OAuth callback failed: {e}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in OAuth callback: {e}")
        raise HTTPException(status_code=500, detail="Authentication failed")


@router.post("/sync/procore", response_model=SyncResponse)
async def trigger_sync(
    request: SyncRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
) -> SyncResponse:
    """
    Trigger a sync of Procore tools for a project.
    
    Syncs are executed in the background and return immediately with a sync_id.
    Use GET /api/sync/status to check progress.
    
    Query Parameters:
    - project_id: Procore project ID (required)
    - tools: Comma-separated list of tools (drawings, specifications, rfis, submittals)
    - since: ISO timestamp for incremental sync
    - force: Boolean to force re-download
    """
    
    # Check if project exists in DB, create if not
    project = db.query(ProcoreProject).filter_by(
        procore_project_id=request.project_id
    ).first()
    
    if not project:
        # Fetch project details from Procore to validate it exists
        try:
            from app.core.api_client import get_client
            client = get_client()
            proj_data = await client.get(f"/rest/v1.0/projects/{request.project_id}")
            
            project = ProcoreProject(
                procore_project_id=request.project_id,
                name=proj_data.get('name', f'Project {request.project_id}'),
                company_id=proj_data.get('company', {}).get('id', 0),
            )
            db.add(project)
            db.commit()
        except Exception as e:
            logger.error(f"Failed to fetch project from Procore: {e}")
            raise HTTPException(status_code=400, detail=f"Invalid project_id: {request.project_id}")
    
    # Create sync job
    sync_id = str(uuid.uuid4())
    start_time = datetime.utcnow()
    
    sync_jobs[sync_id] = {
        'project_id': request.project_id,
        'tools': request.tools,
        'status': 'pending',
        'started_at': start_time,
        'results': None,
        'error': None,
    }
    
    logger.info(f"Sync triggered", sync_id=sync_id, project_id=request.project_id, tools=request.tools)
    
    # Queue background sync
    background_tasks.add_task(
        _run_sync,
        sync_id=sync_id,
        project_id=request.project_id,
        tools=request.tools,
        since=request.since,
        force=request.force,
    )
    
    return SyncResponse(
        success=True,
        sync_id=sync_id,
        project_id=request.project_id,
        tools=request.tools,
        started_at=start_time,
        status="pending",
    )


async def _run_sync(
    sync_id: str,
    project_id: int,
    tools: List[str],
    since: Optional[datetime],
    force: bool,
):
    """Background task to run the actual sync."""
    db = get_session()
    
    try:
        sync_jobs[sync_id]['status'] = 'in_progress'
        results = {}
        
        # Run each tool's sync
        for tool in tools:
            try:
                logger.info(f"Syncing tool", sync_id=sync_id, tool=tool)
                
                if tool == 'drawings':
                    sync = DrawingsSync(project_id, db)
                    result = await sync.sync(since=since, force=force)
                elif tool == 'specifications':
                    sync = SpecificationsSync(project_id, db)
                    result = await sync.sync(since=since, force=force)
                elif tool == 'rfis':
                    sync = RFIsSync(project_id, db)
                    result = await sync.sync(since=since, force=force)
                elif tool == 'submittals':
                    sync = SubmittalsSync(project_id, db)
                    result = await sync.sync(since=since, force=force)
                else:
                    result = {'success': False, 'error': f'Unknown tool: {tool}'}
                
                results[tool] = result
                
            except Exception as e:
                logger.error(f"Error syncing tool: {e}", sync_id=sync_id, tool=tool)
                results[tool] = {'success': False, 'error': str(e)}
        
        sync_jobs[sync_id]['status'] = 'completed'
        sync_jobs[sync_id]['results'] = results
        
        logger.info(f"Sync completed", sync_id=sync_id, project_id=project_id)
        
    except Exception as e:
        logger.error(f"Sync failed: {e}", sync_id=sync_id)
        sync_jobs[sync_id]['status'] = 'failed'
        sync_jobs[sync_id]['error'] = str(e)
    finally:
        db.close()


@router.get("/sync/status", response_model=SyncStatusResponse)
async def get_sync_status(
    project_id: int = Query(..., description="Procore project ID"),
    db: Session = Depends(get_db)
) -> SyncStatusResponse:
    """
    Get sync status and history for a project.
    
    Returns last sync times and statistics for each tool.
    """
    
    # Get project
    project = db.query(ProcoreProject).filter_by(
        procore_project_id=project_id
    ).first()
    
    if not project:
        raise HTTPException(status_code=404, detail=f"Project {project_id} not found")
    
    # Get sync metadata
    metadata = db.query(SyncTrackingMetadata).filter_by(
        project_id=project.id
    ).first()
    
    # Get latest sync history for each tool
    tools = ['drawings', 'specifications', 'rfis', 'submittals']
    syncs = []
    
    for tool in tools:
        sync_record = db.query(SyncHistory).filter_by(
            project_id=project.id,
            tool_type=tool,
            status='success'
        ).order_by(SyncHistory.completed_at.desc()).first()
        
        last_sync = None
        items_found = None
        items_processed = None
        items_failed = None
        
        if sync_record:
            last_sync = sync_record.completed_at
            items_processed = sync_record.items_processed
            items_failed = sync_record.items_failed
            if sync_record.metadata:
                items_found = sync_record.metadata.get('items_found')
        
        syncs.append(SyncStatusItem(
            tool=tool,
            last_sync=last_sync,
            items_found=items_found,
            items_processed=items_processed,
            items_failed=items_failed,
            status=sync_record.status if sync_record else None,
        ))
    
    return SyncStatusResponse(
        project_id=project_id,
        last_full_sync=metadata.last_sync_full if metadata else None,
        syncs=syncs,
    )


@router.get("/sync/jobs/{sync_id}")
async def get_sync_job(sync_id: str):
    """Get status of a specific sync job."""
    if sync_id not in sync_jobs:
        raise HTTPException(status_code=404, detail="Sync job not found")
    
    job = sync_jobs[sync_id]
    return SyncResponse(
        success=job['status'] != 'failed',
        sync_id=sync_id,
        project_id=job['project_id'],
        tools=job['tools'],
        started_at=job['started_at'],
        status=job['status'],
        results=job['results'],
        error=job['error'],
    )


@router.get("/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "timestamp": datetime.utcnow().isoformat(),
    }


@router.post("/auth/client-credentials")
async def get_client_credentials_token():
    """
    Get access token using Client Credentials grant (for service-to-service auth).
    """
    try:
        result = await token_manager.get_client_credentials_token()
        return {
            "success": True,
            "access_token": result['access_token'],
            "expires_in": result['expires_in'],
            "token_type": "Bearer",
        }
    except ProcoreAuthError as e:
        logger.error(f"Client credentials request failed: {e}")
        raise HTTPException(status_code=400, detail=str(e))
