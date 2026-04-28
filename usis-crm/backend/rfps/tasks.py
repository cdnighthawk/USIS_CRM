from celery import shared_task

from rfps.services import send_email_via_smtp


@shared_task(name='rfps.send_rfp_email_task')
def send_rfp_email_task(to_email: str, subject: str, html_body: str):
    """Celery task wrapper for SMTP email dispatch."""
    return send_email_via_smtp(to_email, subject, html_body)
