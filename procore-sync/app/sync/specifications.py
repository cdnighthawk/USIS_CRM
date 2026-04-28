"""
Specifications sync module - downloads specification sections/divisions as PDFs.
"""
from typing import Optional, List, Dict, Any
from datetime import datetime
from sqlalchemy.orm import Session
from app.core.api_client import get_client, ProcoreAPIError
from app.core.logging_config import get_logger
from app.db.models import Specification, ProcoreProject, SyncTrackingMetadata
from app.storage import storage_manager

logger = get_logger(__name__)


class SpecificationsSync:
    """Sync specifications from Procore."""
    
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
        Sync specifications for a project.
        
        Args:
            since: Only sync specs updated after this timestamp
            force: Force re-download even if already synced
            
        Returns:
            Sync result with stats
        """
        logger.info(f"Starting specifications sync", project_id=self.project_id)
        
        try:
            # Get last sync time if not forced
            if not force and not since:
                metadata = self.db.query(SyncTrackingMetadata).filter_by(
                    project_id=self.project_id
                ).first()
                if metadata and metadata.last_specifications_sync:
                    since = metadata.last_specifications_sync
            
            # Try to list specification sections
            # Note: This endpoint structure varies; some projects may use Divisions
            endpoint = f"/rest/v1.0/projects/{self.project_id}/specifications"
            params = {}
            
            if since:
                params['updated_at_after'] = since.isoformat()
            
            specs_count = 0
            async for spec in self.client.get_paginated(endpoint, params=params):
                specs_count += 1
                await self._process_specification(spec)
            
            # Try divisions endpoint as fallback
            if specs_count == 0:
                await self._sync_divisions()
            
            # Update last sync time
            metadata = self.db.query(SyncTrackingMetadata).filter_by(
                project_id=self.project_id
            ).first()
            if not metadata:
                metadata = SyncTrackingMetadata(project_id=self.project_id)
                self.db.add(metadata)
            
            metadata.last_specifications_sync = datetime.utcnow()
            self.db.commit()
            
            logger.info(
                f"Specifications sync complete",
                project_id=self.project_id,
                processed=self.processed,
                failed=self.failed
            )
            
            return {
                'success': True,
                'items_found': specs_count,
                'items_processed': self.processed,
                'items_failed': self.failed,
            }
            
        except Exception as e:
            logger.error(f"Specifications sync failed: {e}", project_id=self.project_id)
            return {
                'success': False,
                'error': str(e),
                'items_processed': self.processed,
                'items_failed': self.failed,
            }
    
    async def _process_specification(self, spec: Dict[str, Any]):
        """
        Process a single specification section.
        
        Args:
            spec: Specification object from Procore API
        """
        try:
            spec_id = spec.get('id')
            section_number = spec.get('number', 'UNKNOWN')
            section_title = spec.get('title')
            division_number = spec.get('division', {}).get('number')
            division_title = spec.get('division', {}).get('title')
            
            logger.info(f"Processing specification", number=section_number, id=spec_id)
            
            # Look for PDF URL in spec
            pdf_url = spec.get('pdf_url') or spec.get('url')
            
            if not pdf_url:
                logger.warning(f"No PDF URL found for specification", spec=section_number)
                self.failed += 1
                return
            
            # Check if already downloaded
            existing = self.db.query(Specification).filter_by(
                procore_spec_id=spec_id,
                project_id=self.project_id
            ).first()
            
            if existing and existing.status == 'success' and existing.checksum:
                logger.info(f"Specification already synced", spec=section_number)
                self.processed += 1
                return
            
            # Download PDF
            logger.info(f"Downloading specification PDF", spec=section_number)
            response = await self.client.download_file(pdf_url)
            
            # Save to storage
            result = await storage_manager.save_specification(
                response.content,
                division_number or "00",
                division_title or "General",
                section_number,
                section_title or "Specification",
                metadata={
                    'procore_id': spec_id,
                    'url': pdf_url,
                }
            )
            
            # Update or create database record
            if existing:
                existing.pdf_url = pdf_url
                existing.local_path = result['local_path']
                existing.checksum = result['checksum']
                existing.status = 'success'
                existing.downloaded_at = datetime.utcnow()
                existing.procore_updated_at = spec.get('updated_at')
            else:
                new_spec = Specification(
                    project_id=self.project_id,
                    procore_spec_id=spec_id,
                    section_number=section_number,
                    section_title=section_title,
                    division_number=division_number,
                    division_title=division_title,
                    pdf_url=pdf_url,
                    local_path=result['local_path'],
                    checksum=result['checksum'],
                    status='success',
                    downloaded_at=datetime.utcnow(),
                    procore_updated_at=spec.get('updated_at'),
                )
                self.db.add(new_spec)
            
            self.db.commit()
            self.processed += 1
            logger.info(f"Specification synced successfully", spec=section_number)
            
        except ProcoreAPIError as e:
            logger.error(f"API error processing specification: {e}")
            self.failed += 1
        except Exception as e:
            logger.error(f"Error processing specification: {e}")
            self.failed += 1
    
    async def _sync_divisions(self):
        """Fallback: sync using Divisions endpoint."""
        try:
            endpoint = f"/rest/v1.0/projects/{self.project_id}/specifications/divisions"
            async for division in self.client.get_paginated(endpoint):
                await self._process_division(division)
        except Exception as e:
            logger.warning(f"Could not sync divisions: {e}")
    
    async def _process_division(self, division: Dict[str, Any]):
        """Process a specification division."""
        try:
            div_id = division.get('id')
            div_number = division.get('number')
            div_title = division.get('title')
            
            # List sections within division
            endpoint = f"/rest/v1.0/projects/{self.project_id}/specifications/divisions/{div_id}/sections"
            async for section in self.client.get_paginated(endpoint):
                section['division'] = {'number': div_number, 'title': div_title}
                await self._process_specification(section)
        except Exception as e:
            logger.error(f"Error processing division: {e}")
