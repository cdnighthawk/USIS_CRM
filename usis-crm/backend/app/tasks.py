from __future__ import annotations

import logging

from celery import shared_task  # type: ignore[import-not-found]

from activity.routes import log_activity_event
from app.services.autodesk_service import AutodeskService

logger = logging.getLogger(__name__)


@shared_task(name='autodesk.auto_estimate_bid')
def auto_estimate_bid(bid_id: int):
    """Autodesk WILL_SUBMIT auto-estimate pipeline.

    Reuses the existing async-task pattern already present for RFP email dispatch.
    The new Autodesk path is additive only and does not touch the existing manual
    upload flow in the Document & Compliance Hub.
    """
    try:
        context = AutodeskService.get_bid_context(int(bid_id))
    except Exception as exc:
        logger.exception('Failed to resolve Autodesk bid context for bid_id=%s', bid_id)
        return f'Bid context lookup failed: {exc}'

    project_id = int(context['project_id'])
    if not AutodeskService.auto_download_documents(int(bid_id)):
        log_activity_event(
            'autodesk_auto_estimate_failed',
            entity_type='project',
            entity_id=project_id,
            project_id=project_id,
            description='Autodesk auto-download failed before estimating could start',
            metadata={'bid_id': int(bid_id)},
            triggered_by='autodesk-auto-estimate',
        )
        return 'Autodesk download failed'

    estimates_created = 0
    submittals_created = 0
    ai_error = None
    try:
        from ai.routes import generate_estimates_from_specs, generate_submittals_from_specs

        estimates_created = int(generate_estimates_from_specs(project_id) or 0)
        submittals_created = int(generate_submittals_from_specs(project_id) or 0)
    except Exception as exc:
        ai_error = str(exc)
        logger.exception('Autodesk auto-estimate AI chain failed for bid_id=%s', bid_id)

    description = 'Auto-Estimate Complete — Triggered by BC Will Submit'
    if ai_error:
        description = 'Autodesk documents ingested, but downstream AI extraction needs attention'

    log_activity_event(
        'autodesk_auto_estimate_complete',
        entity_type='project',
        entity_id=project_id,
        project_id=project_id,
        description=description,
        metadata={
            'bid_id': int(bid_id),
            'estimates_created': estimates_created,
            'submittals_created': submittals_created,
            'ai_error': ai_error,
            'provider': 'grok-default-existing-path',
        },
        items_created=estimates_created + submittals_created,
        triggered_by='autodesk-auto-estimate',
    )

    monitor_rfis_and_revisions.apply_async(args=[int(bid_id)], countdown=AutodeskService.MONITOR_INTERVAL_SECONDS)
    return 'Auto-bid pipeline complete'


@shared_task(name='autodesk.monitor_rfis_and_revisions')
def monitor_rfis_and_revisions(bid_id: int):
    """Background Autodesk RFI/revision polling loop for finish-trade change detection."""
    try:
        result = AutodeskService.poll_rfis_and_revisions(int(bid_id))
        monitor_rfis_and_revisions.apply_async(args=[int(bid_id)], countdown=AutodeskService.MONITOR_INTERVAL_SECONDS)
        return result
    except Exception as exc:
        logger.exception('Autodesk revision monitor failed for bid_id=%s', bid_id)
        return {'success': False, 'bid_id': int(bid_id), 'error': str(exc)}


@shared_task(name='autodesk.bulk_auto_download_documents')
def bulk_auto_download_documents(limit: int = 25, include_leads: bool = True, backfill_links: bool = True):
    """Bulk auto-download Autodesk/BC files into Document Hub for linked records."""
    try:
        return AutodeskService.bulk_auto_download_documents(
            limit=int(limit),
            include_leads=bool(include_leads),
            backfill_links=bool(backfill_links),
        )
    except Exception as exc:
        logger.exception('Autodesk bulk auto-download task failed')
        return {'success': False, 'error': str(exc)}


@shared_task(name='lead_bid.run_ai_review')
def lead_ai_review_task(lead_id: int, user_id: int | None = None, email: str | None = None):
    """Queued wrapper for the Lead Bid local AI feasibility review."""
    try:
        from leads.routes import run_bid_feasibility_review_sync

        # Matches DrawingViewer AI flow, but runs in a queue-friendly wrapper.
        return run_bid_feasibility_review_sync(int(lead_id), current_user_id=user_id, current_email=email)
    except Exception as exc:
        logger.exception('Lead AI review task failed for lead_id=%s', lead_id)
        return {'success': False, 'error': str(exc)}


@shared_task(name='lead_bid.auto_handoff')
def lead_award_handoff_task(lead_id: int, user_id: int | None = None, email: str | None = None):
    """Queued wrapper for the Lead-to-Project award handoff."""
    try:
        from leads.routes import auto_create_project_from_lead

        return auto_create_project_from_lead(int(lead_id), current_user_id=user_id, current_email=email)
    except Exception as exc:
        logger.exception('Lead award handoff task failed for lead_id=%s', lead_id)
        return {'success': False, 'error': str(exc)}
