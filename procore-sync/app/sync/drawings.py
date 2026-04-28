"""
Drawings sync module - downloads latest drawing revisions as PDFs.
"""
from typing import Optional, List, Dict, Any
from datetime import datetime
from sqlalchemy.orm import Session
from app.core.api_client import get_client, ProcoreAPIError
from app.core.logging_config import get_logger
from app.db.models import Drawing, ProcoreProject, SyncTrackingMetadata
from app.storage import storage_manager

logger = get_logger(__name__)


class DrawingsSync:
    """Sync drawings from Procore."""
    
    def __init__(self, project_id: int, db: Session):
        self.project_id = project_id
        self.db = db
        self.client = get_client()
        self.processed = 0
        self.failed = 0
    
    async def sync(
        self,
        since: Optional[datetime] = None,
        force: bool = False
    ) -> Dict[str, Any]:
        """
        Sync drawings for a project.
        
        Args:
            since: Only sync drawings updated after this timestamp
            force: Force re-download even if already synced
            
        Returns:
            Sync result with stats
        """
        logger.info(f"Starting drawings sync", project_id=self.project_id)
        
        try:
            # Get last sync time if not forced
            if not force and not since:
                metadata = self.db.query(SyncTrackingMetadata).filter_by(
                    project_id=self.project_id
                ).first()
                if metadata and metadata.last_drawings_sync:
                    since = metadata.last_drawings_sync
            
            # List all drawings
            endpoint = f"/rest/v1.0/projects/{self.project_id}/drawings"
            params = {
                'view': 'normal',  # Get full details including revision info
            }
            
            if since:
                # Format for Procore: RFC3339 format
                params['updated_at_after'] = since.isoformat()
            
            drawings_count = 0
            async for drawing in self.client.get_paginated(endpoint, params=params):
                drawings_count += 1
                await self._process_drawing(drawing)
            
            # Update last sync time
            metadata = self.db.query(SyncTrackingMetadata).filter_by(
                project_id=self.project_id
            ).first()
            if not metadata:
                metadata = SyncTrackingMetadata(project_id=self.project_id)
                self.db.add(metadata)
            
            metadata.last_drawings_sync = datetime.utcnow()
            self.db.commit()
            
            logger.info(
                f"Drawings sync complete",
                project_id=self.project_id,
                processed=self.processed,
                failed=self.failed,
                found=drawings_count
            )
            
            return {
                'success': True,
                'items_found': drawings_count,
                'items_processed': self.processed,
                'items_failed': self.failed,
            }
            
        except Exception as e:
            logger.error(f"Drawings sync failed: {e}", project_id=self.project_id)
            return {
                'success': False,
                'error': str(e),
                'items_processed': self.processed,
                'items_failed': self.failed,
            }
    
    async def _process_drawing(self, drawing: Dict[str, Any]):
        """
        Process a single drawing, downloading latest revision PDF.
        
        Args:
            drawing: Drawing object from Procore API
        """
        try:
            drawing_id = drawing.get('id')
            drawing_number = drawing.get('number', 'UNKNOWN')
            drawing_title = drawing.get('title')
            
            logger.info(f"Processing drawing", number=drawing_number, id=drawing_id)
            
            # Check if already in database
            existing = self.db.query(Drawing).filter_by(
                procore_drawing_id=drawing_id,
                project_id=self.project_id
            ).first()
            
            # Get drawing revisions
            endpoint = f"/rest/v1.0/projects/{self.project_id}/drawings/{drawing_id}/revisions"
            revisions = []
            async for rev in self.client.get_paginated(endpoint):
                revisions.append(rev)
            
            if not revisions:
                logger.warning(f"No revisions found", drawing=drawing_number)
                return
            
            # Use latest revision
            latest_rev = revisions[-1]  # Assume last is latest
            revision_id = latest_rev.get('id')
            revision_number = latest_rev.get('revision_number', 0)
            pdf_url = latest_rev.get('pdf_url')
            
            if not pdf_url:
                logger.warning(f"No PDF URL for revision", drawing=drawing_number)
                self.failed += 1
                return
            
            # Check if already downloaded (by checksum)
            if existing and existing.current_revision_id == revision_id and existing.status == 'success':
                logger.info(f"Drawing already synced", drawing=drawing_number)
                self.processed += 1
                return
            
            # Download PDF
            logger.info(f"Downloading PDF", drawing=drawing_number, url=pdf_url)
            response = await self.client.download_file(pdf_url)
            
            # Save to storage
            result = await storage_manager.save_drawing(
                response.content,
                drawing_number,
                revision_number,
                set_name=None,
                metadata={
                    'procore_id': drawing_id,
                    'title': drawing_title,
                    'revision_id': revision_id,
                    'url': pdf_url,
                }
            )
            
            # Update or create database record
            if existing:
                existing.current_revision_id = revision_id
                existing.revision_number = revision_number
                existing.pdf_url = pdf_url
                existing.local_path = result['local_path']
                existing.checksum = result['checksum']
                existing.status = 'success'
                existing.downloaded_at = datetime.utcnow()
                existing.procore_updated_at = drawing.get('updated_at')
            else:
                new_drawing = Drawing(
                    project_id=self.project_id,
                    procore_drawing_id=drawing_id,
                    number=drawing_number,
                    title=drawing_title,
                    revision_number=revision_number,
                    current_revision_id=revision_id,
                    pdf_url=pdf_url,
                    local_path=result['local_path'],
                    checksum=result['checksum'],
                    status='success',
                    downloaded_at=datetime.utcnow(),
                    procore_updated_at=drawing.get('updated_at'),
                    metadata={
                        'revision_id': revision_id,
                        'url': pdf_url,
                    }
                )
                self.db.add(new_drawing)
            
            self.db.commit()
            self.processed += 1
            logger.info(f"Drawing synced successfully", drawing=drawing_number)
            
        except ProcoreAPIError as e:
            logger.error(f"API error processing drawing: {e}")
            self.failed += 1
        except Exception as e:
            logger.error(f"Error processing drawing: {e}")
            self.failed += 1
