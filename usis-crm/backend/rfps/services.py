import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from flask import render_template


def send_email_via_smtp(to_email: str, subject: str, html_body: str) -> Optional[str]:
    """Send one HTML email using configured SMTP settings.

    Returns an error string on failure; returns None on success.
    """
    smtp_host = os.getenv('SMTP_HOST', '').strip()
    smtp_port = int(os.getenv('SMTP_PORT', '587'))
    smtp_user = os.getenv('SMTP_USER', '').strip()
    smtp_pass = os.getenv('SMTP_PASS', '').strip()
    smtp_sender = os.getenv('SMTP_SENDER', smtp_user or 'no-reply@usiscrm.local').strip()

    if not smtp_host:
        print(f'[RFP email skipped] SMTP_HOST not configured. Would send to {to_email}.')
        return None

    try:
        import smtplib
        from email.mime.multipart import MIMEMultipart
        from email.mime.text import MIMEText

        msg = MIMEMultipart('alternative')
        msg['Subject'] = subject
        msg['From'] = smtp_sender
        msg['To'] = to_email
        msg.attach(MIMEText(html_body, 'html'))

        with smtplib.SMTP(smtp_host, smtp_port, timeout=20) as server:
            if os.getenv('SMTP_USE_TLS', '1').strip().lower() not in {'0', 'false', 'no'}:
                server.starttls()
            if smtp_user:
                server.login(smtp_user, smtp_pass)
            server.sendmail(smtp_sender, [to_email], msg.as_string())
        return None
    except Exception as exc:
        return str(exc)


def _parse_due_datetime(due_raw: Any) -> Optional[datetime]:
    if due_raw is None:
        return None
    if isinstance(due_raw, datetime):
        return due_raw
    try:
        return datetime.fromisoformat(str(due_raw).replace('Z', '+00:00'))
    except Exception:
        return None


def render_rfp_invitation_email_html(
    rfp: Dict[str, Any],
    vendor_name: str,
    submit_link: str,
    company: Dict[str, str],
) -> str:
    """Render the professional RFP invitation email HTML using Jinja2."""
    due_raw = rfp.get('due_date')
    due_dt = _parse_due_datetime(due_raw)

    due_display = due_raw
    if due_dt:
        due_display = due_dt.strftime('%m/%d/%Y %I:%M %p')

    now = datetime.now(timezone.utc)
    hours_until_due: Optional[float] = None
    urgency = 'normal'
    if due_dt:
        due_cmp = due_dt if due_dt.tzinfo else due_dt.replace(tzinfo=timezone.utc)
        hours_until_due = (due_cmp - now).total_seconds() / 3600
        if hours_until_due <= 0:
            urgency = 'overdue'
        elif hours_until_due <= 24:
            urgency = 'urgent'
        elif hours_until_due <= 72:
            urgency = 'watch'

    line_items = rfp.get('line_items') or []
    line_items_preview = line_items[:18]

    return render_template(
        'emails/rfp_invitation_email.html',
        company=company,
        vendor_name=vendor_name,
        rfp_title=rfp.get('title') or 'Request for Proposal',
        rfp_description=rfp.get('description') or '',
        due_date=due_display,
        due_hours_remaining=hours_until_due,
        due_urgency=urgency,
        line_items=line_items_preview,
        line_item_count=len(line_items),
        line_item_hidden_count=max(0, len(line_items) - len(line_items_preview)),
        submit_link=submit_link,
    )


def _dispatch_with_celery(email_jobs: List[Dict[str, str]]) -> Optional[List[Optional[str]]]:
    """Try Celery dispatch if worker config is present; return None to fallback."""
    if not email_jobs:
        return []

    if not os.getenv('CELERY_BROKER_URL', '').strip():
        return None

    try:
        from rfps.tasks import send_rfp_email_task
    except Exception:
        return None

    try:
        timeout_seconds = int(os.getenv('RFP_EMAIL_CELERY_WAIT_SECONDS', '45'))
        async_results = [
            send_rfp_email_task.delay(job['to_email'], job['subject'], job['html'])
            for job in email_jobs
        ]

        results: List[Optional[str]] = []
        for res in async_results:
            try:
                err = res.get(timeout=timeout_seconds)
                results.append(err if err else None)
            except Exception as exc:
                results.append(str(exc))
        return results
    except Exception:
        return None


def dispatch_rfp_email_batch(email_jobs: List[Dict[str, str]]) -> List[Optional[str]]:
    """Send email jobs asynchronously.

    Uses Celery when available/configured, otherwise falls back to a thread pool.
    Returns one result per input job in the same order (`None` = success).
    """
    if not email_jobs:
        return []

    celery_results = _dispatch_with_celery(email_jobs)
    if celery_results is not None:
        return celery_results

    max_workers = min(6, len(email_jobs))
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        futures = [
            pool.submit(send_email_via_smtp, job['to_email'], job['subject'], job['html'])
            for job in email_jobs
        ]
        return [future.result() for future in futures]
