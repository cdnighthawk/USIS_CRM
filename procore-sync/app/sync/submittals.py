"""
Submittals sync module - downloads submittal attachments with markup support.
"""
from typing import Optional, List, Dict, Any
from datetime import datetime
from sqlalchemy.orm import Session
from app.core.api_client import get_client, ProcoreAPIError
from app.core.logging_config import get_logger
from app.db.models import Submittal, SubmittalAttachment, ProcoreProject, SyncTrackingMetadata
from app.storage import storage_manager

logger = get_logger(__name__)


class SubmittalsSync:
    """Sync submittals from Procore."""
    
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
        Sync submittals for a project.
        
        Args:
            since: Only sync submittals updated after this timestamp
            force: Force re-download even if already synced
            
        Returns:
            Sync result with stats
        """
        logger.info(f"Starting submittals sync", project_id=self.project_id)
        
        try:
            # Get last sync time if not forced
            if not force and not since:
                metadata = self.db.query(SyncTrackingMetadata).filter_by(
                    project_id=self.project_id
                ).first()
                if metadata and metadata.last_submittals_sync:
                    since = metadata.last_submittals_sync
            
            # List all submittals
            endpoint = f"/rest/v1.0/projects/{self.project_id}/submittals"
            params = {}
            
            if since:
                params['updated_at_after'] = since.isoformat()
            
            submittals_count = 0
            async for submittal in self.client.get_paginated(endpoint, params=params):
                submittals_count += 1
                await self._process_submittal(submittal)
            
            # Update last sync time
            metadata = self.db.query(SyncTrackingMetadata).filter_by(
                project_id=self.project_id
            ).first()
            if not metadata:
                metadata = SyncTrackingMetadata(project_id=self.project_id)
                self.db.add(metadata)
            
            metadata.last_submittals_sync = datetime.utcnow()
            self.db.commit()
            
            logger.info(
                f"Submittals sync complete",
                project_id=self.project_id,
                processed=self.processed,
                failed=self.failed,
                found=submittals_count
            )
            
            return {
                'success': True,
                'items_found': submittals_count,
                'items_processed': self.processed,
                'items_failed': self.failed,
            }
            
        except Exception as e:
            logger.error(f"Submittals sync failed: {e}", project_id=self.project_id)
            return {
                'success': False,
                'error': str(e),
                'items_processed': self.processed,
                'items_failed': self.failed,
            }
    
    async def _process_submittal(self, submittal: Dict[str, Any]):
        """
        Process a single submittal with attachments and markup.
        
        Args:
            submittal: Submittal object from Procore API
        """
        try:
            submittal_id = submittal.get('id')
            submittal_number = submittal.get('number', 'UNKNOWN')
            submittal_title = submittal.get('title')
            
            logger.info(f"Processing submittal", number=submittal_number, id=submittal_id)
            
            # Check if already in database
            existing = self.db.query(Submittal).filter_by(
                procore_submittal_id=submittal_id,
                project_id=self.project_id
            ).first()
            
            # Process attachments with markup
            attachment_count = 0
            try:
                await self._process_submittal_attachments_with_markup(
                    submittal_id,
                    submittal_number,
                    submittal_title
                )
                # Count attachments processed
                attachment_count = self.db.query(SubmittalAttachment).filter(
                    SubmittalAttachment.submittal_id == (existing.id if existing else None)
                ).count() if existing else 0
            except Exception as e:
                logger.warning(f"Could not fetch markup attachments: {e}")
                # Fall back to regular attachments
                attachments = submittal.get('attachments', [])
                for attachment in attachments:
                    if await self._process_submittal_attachment(
                        submittal_id,
                        submittal_number,
                        submittal_title,
                        attachment,
                        with_markup=False
                    ):
                        attachment_count += 1
            
            # Update or create submittal record
            if existing:
                existing.status = 'success' if attachment_count > 0 else 'no_attachments'
                existing.downloaded_at = datetime.utcnow()
                existing.procore_updated_at = submittal.get('updated_at')
            else:
                new_submittal = Submittal(
                    project_id=self.project_id,
                    procore_submittal_id=submittal_id,
                    number=submittal_number,
                    title=submittal_title,
                    status_code=submittal.get('status', {}).get('code'),
                    status='success' if attachment_count > 0 else 'no_attachments',
                    downloaded_at=datetime.utcnow(),
                    procore_updated_at=submittal.get('updated_at'),
                    metadata={
                        'title': submittal_title,
                        'attachment_count': attachment_count,
                    }
                )
                self.db.add(new_submittal)
            
            self.db.commit()
            self.processed += 1
            logger.info(f"Submittal synced successfully", submittal=submittal_number, attachments=attachment_count)
            
        except ProcoreAPIError as e:
            logger.error(f"API error processing submittal: {e}")
            self.failed += 1
        except Exception as e:
            logger.error(f"Error processing submittal: {e}")
            self.failed += 1
    
    async def _process_submittal_attachments_with_markup(
        self,
        submittal_id: int,
        submittal_number: str,
        submittal_title: Optional[str]
    ):
        """
        Process submittal attachments using the markup endpoint.
        
        Uses /rest/v1.1/projects/{project_id}/submittals/attachments_with_markup
        """
        # First, get the submittal record ID from database
        submittal_record = self.db.query(Submittal).filter_by(
            procore_submittal_id=submittal_id,
            project_id=self.project_id
        ).first()
        
        if not submittal_record:
            logger.warning(f"Submittal record not found in DB")
            return
        
        try:
            # Use v1.1 endpoint for attachments with markup
            endpoint = f"/rest/v1.1/projects/{self.project_id}/submittals/{submittal_id}/attachments_with_markup"
            
            async for attachment in self.client.get_paginated(endpoint):
                await self._process_submittal_attachment(
                    submittal_id,
                    submittal_number,
                    submittal_title,
                    attachment,
                    with_markup=True
                )
        except ProcoreAPIError as e:
            logger.warning(f"Markup endpoint not available: {e}")
            # Will fall back to regular attachments
            raise
    
    async def _process_submittal_attachment(
        self,
        submittal_id: int,
        submittal_number: str,
        submittal_title: Optional[str],
        attachment: Dict[str, Any],
        with_markup: bool = False
    ) -> bool:
        """
        Process a single submittal attachment.
        
        Args:
            submittal_id: Procore submittal ID
            submittal_number: Submittal number
            submittal_title: Submittal title
            attachment: Attachment object
            with_markup: Whether this is from the markup endpoint
            
        Returns:
            True if successfully processed
        """
        try:
            attachment_id = attachment.get('id')
            filename = attachment.get('filename', f'attachment_{attachment_id}')
            download_url = attachment.get('download_url') or attachment.get('url')
            markup_url = attachment.get('markup_url') if with_markup else None
            
            if not download_url:
                logger.warning(f"No download URL for submittal attachment", attachment=filename)
                return False
            
            # Get submittal record
            submittal_record = self.db.query(Submittal).filter_by(
                procore_submittal_id=submittal_id,
                project_id=self.project_id
            ).first()
            
            if not submittal_record:
                return False
            
            # Check if already downloaded
            existing = self.db.query(SubmittalAttachment).filter_by(
                procore_attachment_id=attachment_id,
                submittal_id=submittal_record.id
            ).first()
            
            if existing and existing.status == 'success' and existing.checksum:
                logger.debug(f"Submittal attachment already synced", filename=filename)
                return True
            
            # Download main attachment
            logger.info(f"Downloading submittal attachment", filename=filename)
            response = await self.client.download_file(download_url)
            
            # Save to storage
            result = await storage_manager.save_submittal(
                response.content,
                submittal_number,
                submittal_title,
                filename,
                metadata={
                    'procore_id': attachment_id,
                    'procore_submittal_id': submittal_id,
                    'url': download_url,
                }
            )
            
            # Download markup if available
            markup_path = None
            if markup_url:
                try:
                    logger.info(f"Downloading submittal markup", filename=filename)
                    markup_response = await self.client.download_file(markup_url)
                    
                    # Add markup suffix
                    markup_filename = f"{filename}.marked"
                    markup_result = await storage_manager.save_submittal(
                        markup_response.content,
                        submittal_number,
                        submittal_title,
                        markup_filename,
                        metadata={
                            'procore_id': attachment_id,
                            'procore_submittal_id': submittal_id,
                            'type': 'markup',
                            'url': markup_url,
                        }
                    )
                    markup_path = markup_result['local_path']
                except Exception as e:
                    logger.warning(f"Could not download markup: {e}")
            
            # Update or create attachment record
            if existing:
                existing.local_path = result['local_path']
                existing.markup_path = markup_path
                existing.checksum = result['checksum']
                existing.status = 'success'
                existing.downloaded_at = datetime.utcnow()
            else:
                new_attachment = SubmittalAttachment(
                    submittal_id=submittal_record.id,
                    procore_attachment_id=attachment_id,
                    filename=filename,
                    file_size=len(response.content),
                    download_url=download_url,
                    markup_url=markup_url,
                    local_path=result['local_path'],
                    markup_path=markup_path,
                    checksum=result['checksum'],
                    status='success',
                    downloaded_at=datetime.utcnow(),
                )
                self.db.add(new_attachment)
            
            self.db.commit()
            return True
            
        except ProcoreAPIError as e:
            logger.error(f"API error downloading submittal attachment: {e}")
            return False
        except Exception as e:
            logger.error(f"Error processing submittal attachment: {e}")
            return False
