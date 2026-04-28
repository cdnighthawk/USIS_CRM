"""
RFIs sync module - downloads RFI summary PDFs and attachments.
"""
from typing import Optional, List, Dict, Any
from datetime import datetime
from sqlalchemy.orm import Session
from app.core.api_client import get_client, ProcoreAPIError
from app.core.logging_config import get_logger
from app.db.models import RFI, RFIAttachment, ProcoreProject, SyncTrackingMetadata
from app.storage import storage_manager

logger = get_logger(__name__)


class RFIsSync:
    """Sync RFIs from Procore."""
    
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
        Sync RFIs for a project.
        
        Args:
            since: Only sync RFIs updated after this timestamp
            force: Force re-download even if already synced
            
        Returns:
            Sync result with stats
        """
        logger.info(f"Starting RFIs sync", project_id=self.project_id)
        
        try:
            # Get last sync time if not forced
            if not force and not since:
                metadata = self.db.query(SyncTrackingMetadata).filter_by(
                    project_id=self.project_id
                ).first()
                if metadata and metadata.last_rfis_sync:
                    since = metadata.last_rfis_sync
            
            # List all RFIs
            endpoint = f"/rest/v1.0/projects/{self.project_id}/rfis"
            params = {}
            
            if since:
                params['updated_at_after'] = since.isoformat()
            
            rfis_count = 0
            async for rfi in self.client.get_paginated(endpoint, params=params):
                rfis_count += 1
                await self._process_rfi(rfi)
            
            # Update last sync time
            metadata = self.db.query(SyncTrackingMetadata).filter_by(
                project_id=self.project_id
            ).first()
            if not metadata:
                metadata = SyncTrackingMetadata(project_id=self.project_id)
                self.db.add(metadata)
            
            metadata.last_rfis_sync = datetime.utcnow()
            self.db.commit()
            
            logger.info(
                f"RFIs sync complete",
                project_id=self.project_id,
                processed=self.processed,
                failed=self.failed,
                found=rfis_count
            )
            
            return {
                'success': True,
                'items_found': rfis_count,
                'items_processed': self.processed,
                'items_failed': self.failed,
            }
            
        except Exception as e:
            logger.error(f"RFIs sync failed: {e}", project_id=self.project_id)
            return {
                'success': False,
                'error': str(e),
                'items_processed': self.processed,
                'items_failed': self.failed,
            }
    
    async def _process_rfi(self, rfi: Dict[str, Any]):
        """
        Process a single RFI with summary PDF and attachments.
        
        Args:
            rfi: RFI object from Procore API
        """
        try:
            rfi_id = rfi.get('id')
            rfi_number = rfi.get('number', 'UNKNOWN')
            rfi_subject = rfi.get('subject')
            
            logger.info(f"Processing RFI", number=rfi_number, id=rfi_id)
            
            # Check if already in database
            existing = self.db.query(RFI).filter_by(
                procore_rfi_id=rfi_id,
                project_id=self.project_id
            ).first()
            
            # Try to download summary PDF
            summary_pdf_path = None
            try:
                pdf_endpoint = f"/rest/v1.0/projects/{self.project_id}/rfis/{rfi_id}.pdf"
                # Note: This may return 404 if summary PDF not available
                response = await self.client.download_file(f"{self.client.base_url}{pdf_endpoint}")
                
                result = await storage_manager.save_rfi(
                    response.content,
                    rfi_number,
                    rfi_subject,
                    f"RFI_{rfi_number}_Summary.pdf",
                    metadata={'procore_id': rfi_id, 'type': 'summary'}
                )
                summary_pdf_path = result['local_path']
                logger.info(f"Downloaded RFI summary PDF", rfi=rfi_number)
            except Exception as e:
                logger.warning(f"Could not download RFI summary PDF: {e}")
            
            # Process attachments
            attachments = rfi.get('attachments', [])
            attachment_count = 0
            
            for attachment in attachments:
                if await self._process_rfi_attachment(rfi_id, rfi_number, rfi_subject, attachment):
                    attachment_count += 1
            
            # Update or create RFI record
            if existing:
                existing.summary_pdf_path = summary_pdf_path
                existing.status = 'success' if attachment_count > 0 or summary_pdf_path else 'partial'
                existing.downloaded_at = datetime.utcnow()
                existing.procore_updated_at = rfi.get('updated_at')
            else:
                new_rfi = RFI(
                    project_id=self.project_id,
                    procore_rfi_id=rfi_id,
                    number=rfi_number,
                    subject=rfi_subject,
                    status_code=rfi.get('status', {}).get('code'),
                    summary_pdf_path=summary_pdf_path,
                    status='success' if attachment_count > 0 or summary_pdf_path else 'partial',
                    downloaded_at=datetime.utcnow(),
                    procore_updated_at=rfi.get('updated_at'),
                    metadata={
                        'subject': rfi_subject,
                        'attachment_count': attachment_count,
                    }
                )
                self.db.add(new_rfi)
            
            self.db.commit()
            self.processed += 1
            logger.info(f"RFI synced successfully", rfi=rfi_number, attachments=attachment_count)
            
        except ProcoreAPIError as e:
            logger.error(f"API error processing RFI: {e}")
            self.failed += 1
        except Exception as e:
            logger.error(f"Error processing RFI: {e}")
            self.failed += 1
    
    async def _process_rfi_attachment(
        self,
        rfi_id: int,
        rfi_number: str,
        rfi_subject: Optional[str],
        attachment: Dict[str, Any]
    ) -> bool:
        """
        Process a single RFI attachment.
        
        Returns:
            True if successfully processed
        """
        try:
            attachment_id = attachment.get('id')
            filename = attachment.get('filename', f'attachment_{attachment_id}')
            download_url = attachment.get('download_url') or attachment.get('url')
            
            if not download_url:
                logger.warning(f"No download URL for RFI attachment", attachment=filename)
                return False
            
            # Check if already downloaded
            existing = self.db.query(RFIAttachment).filter_by(
                procore_attachment_id=attachment_id
            ).first()
            
            if existing and existing.status == 'success' and existing.checksum:
                logger.debug(f"RFI attachment already synced", filename=filename)
                return True
            
            # Download attachment
            logger.info(f"Downloading RFI attachment", filename=filename)
            response = await self.client.download_file(download_url)
            
            # Save to storage
            result = await storage_manager.save_rfi(
                response.content,
                rfi_number,
                rfi_subject,
                filename,
                metadata={
                    'procore_id': attachment_id,
                    'procore_rfi_id': rfi_id,
                    'type': 'attachment',
                    'url': download_url,
                }
            )
            
            # Get or create RFI record
            rfi_record = self.db.query(RFI).filter_by(
                procore_rfi_id=rfi_id,
                project_id=self.project_id
            ).first()
            
            if rfi_record:
                # Update or create attachment record
                if existing:
                    existing.local_path = result['local_path']
                    existing.checksum = result['checksum']
                    existing.status = 'success'
                    existing.downloaded_at = datetime.utcnow()
                else:
                    new_attachment = RFIAttachment(
                        rfi_id=rfi_record.id,
                        procore_attachment_id=attachment_id,
                        filename=filename,
                        file_size=len(response.content),
                        download_url=download_url,
                        local_path=result['local_path'],
                        checksum=result['checksum'],
                        status='success',
                        downloaded_at=datetime.utcnow(),
                    )
                    self.db.add(new_attachment)
                
                self.db.commit()
                return True
            else:
                logger.warning(f"RFI record not found for attachment")
                return False
            
        except ProcoreAPIError as e:
            logger.error(f"API error downloading RFI attachment: {e}")
            return False
        except Exception as e:
            logger.error(f"Error processing RFI attachment: {e}")
            return False
