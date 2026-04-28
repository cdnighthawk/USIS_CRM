#!/usr/bin/env python3
"""
BuildingConnected Error Logger
Comprehensive error tracking and notification system for BC polling service
"""

import json
import logging
import smtplib
import os
from datetime import datetime, timezone
try:
    from email.mime.text import MimeText
    from email.mime.multipart import MimeMultipart
except ImportError:
    # Fallback for email functionality
    MimeText = None
    MimeMultipart = None
from typing import Dict, List, Optional
import psycopg2
import psycopg2.extras
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

class BCErrorLogger:
    def __init__(self, log_level=logging.INFO):
        """Initialize the error logging system"""
        
        # Create logs directory if it doesn't exist
        self.logs_dir = Path("logs")
        self.logs_dir.mkdir(exist_ok=True)
        
        # Set up multiple loggers for different types of errors and successes
        self.setup_loggers(log_level)
        
        # Database configuration
        self.db_config = {
            "host": os.getenv('DB_HOST', 'localhost'),
            "port": os.getenv('DB_PORT', 5432),
            "database": os.getenv('DB_NAME', 'CRM'),
            "user": os.getenv('DB_USER', 'postgres'),
            "password": os.getenv('DB_PASSWORD', 'password')
        }
        
        # Email configuration for critical alerts
        self.email_config = {
            "smtp_server": os.getenv('SMTP_SERVER', 'smtp.gmail.com'),
            "smtp_port": int(os.getenv('SMTP_PORT', 587)),
            "smtp_user": os.getenv('SMTP_USER', ''),
            "smtp_password": os.getenv('SMTP_PASSWORD', ''),
            "alert_emails": os.getenv('ALERT_EMAILS', '').split(',') if os.getenv('ALERT_EMAILS') else []
        }
        
        # Success tracking counters
        self.success_counters = {
            'api_calls': 0,
            'database_operations': 0,
            'projects_created': 0,
            'projects_updated': 0,
            'changes_tracked': 0,
            'snapshots_saved': 0
        }
    
    def setup_loggers(self, log_level):
        """Set up multiple specialized loggers"""
        
        # Main application logger
        self.app_logger = logging.getLogger('bc_app')
        self.app_logger.setLevel(log_level)
        
        # API error logger
        self.api_logger = logging.getLogger('bc_api')
        self.api_logger.setLevel(logging.WARNING)
        
        # Database error logger
        self.db_logger = logging.getLogger('bc_database')
        self.db_logger.setLevel(logging.WARNING)
        
        # Critical error logger
        self.critical_logger = logging.getLogger('bc_critical')
        self.critical_logger.setLevel(logging.ERROR)
        
        # Success operations logger
        self.success_logger = logging.getLogger('bc_success')
        self.success_logger.setLevel(logging.INFO)
        
        # Create formatters
        detailed_formatter = logging.Formatter(
            '%(asctime)s - %(name)s - %(levelname)s - %(funcName)s:%(lineno)d - %(message)s'
        )
        
        simple_formatter = logging.Formatter(
            '%(asctime)s - %(levelname)s - %(message)s'
        )
        
        success_formatter = logging.Formatter(
            '%(asctime)s - SUCCESS - %(message)s'
        )
        
        # File handlers
        app_handler = logging.FileHandler(self.logs_dir / 'bc_app.log')
        app_handler.setFormatter(detailed_formatter)
        
        api_handler = logging.FileHandler(self.logs_dir / 'bc_api_errors.log')
        api_handler.setFormatter(detailed_formatter)
        
        db_handler = logging.FileHandler(self.logs_dir / 'bc_database_errors.log')
        db_handler.setFormatter(detailed_formatter)
        
        critical_handler = logging.FileHandler(self.logs_dir / 'bc_critical_errors.log')
        critical_handler.setFormatter(detailed_formatter)
        
        success_handler = logging.FileHandler(self.logs_dir / 'bc_success.log')
        success_handler.setFormatter(success_formatter)
        
        # Console handler for real-time monitoring
        console_handler = logging.StreamHandler()
        console_handler.setFormatter(simple_formatter)
        
        # Add handlers to loggers
        self.app_logger.addHandler(app_handler)
        self.app_logger.addHandler(console_handler)
        
        self.api_logger.addHandler(api_handler)
        self.api_logger.addHandler(console_handler)
        
        self.db_logger.addHandler(db_handler)
        self.db_logger.addHandler(console_handler)
        
        self.critical_logger.addHandler(critical_handler)
        self.critical_logger.addHandler(console_handler)
        
        self.success_logger.addHandler(success_handler)
        self.success_logger.addHandler(console_handler)
    
    def log_api_error(self, error_type: str, endpoint: str, status_code: int = None, 
                     response_text: str = None, exception: Exception = None):
        """Log API-related errors with detailed context"""
        
        error_data = {
            'error_type': error_type,
            'endpoint': endpoint,
            'status_code': status_code,
            'response_text': response_text[:1000] if response_text else None,  # Truncate long responses
            'timestamp': datetime.now(timezone.utc).isoformat(),
            'exception': str(exception) if exception else None
        }
        
        if status_code and status_code >= 500:
            # Server errors are critical
            self.critical_logger.error(f"🚨 CRITICAL API ERROR: {error_type} - {endpoint} - Status: {status_code}")
            self.send_critical_alert(f"BC API Server Error: {error_type}", error_data)
        elif status_code and status_code == 401:
            # Authentication errors are critical
            self.critical_logger.error(f"🔐 AUTHENTICATION ERROR: {error_type} - {endpoint}")
            self.send_critical_alert(f"BC Authentication Failure: {error_type}", error_data)
        else:
            self.api_logger.warning(f"API Error: {error_type} - {endpoint} - Status: {status_code}")
        
        # Store in database
        self.store_error_in_db('api_error', error_data)
        
        return error_data
    
    def log_database_error(self, operation: str, table: str = None, 
                          exception: Exception = None, data: Dict = None):
        """Log database-related errors"""
        
        error_data = {
            'error_type': 'database_error',
            'operation': operation,
            'table': table,
            'exception': str(exception) if exception else None,
            'data_snippet': str(data)[:500] if data else None,  # First 500 chars of data
            'timestamp': datetime.now(timezone.utc).isoformat()
        }
        
        if 'connection' in operation.lower() or 'timeout' in str(exception).lower():
            # Database connection issues are critical
            self.critical_logger.error(f"🚨 CRITICAL DB ERROR: {operation} - {table}")
            self.send_critical_alert(f"Database Connection Error: {operation}", error_data)
        else:
            self.db_logger.error(f"💾 Database Error: {operation} - {table} - {exception}")
        
        # Try to store in database (if connection is available)
        try:
            self.store_error_in_db('database_error', error_data)
        except:
            # If database is down, write to file
            self.write_error_to_file('database_errors_backup.json', error_data)
        
        return error_data
    
    def log_sync_error(self, sync_id: int, error_phase: str, 
                      exception: Exception = None, context: Dict = None):
        """Log synchronization process errors"""
        
        error_data = {
            'error_type': 'sync_error',
            'sync_id': sync_id,
            'error_phase': error_phase,
            'exception': str(exception) if exception else None,
            'context': context,
            'timestamp': datetime.now(timezone.utc).isoformat()
        }
        
        self.app_logger.error(f"Sync Error (ID: {sync_id}): {error_phase} - {exception}")
        
        # Store in database
        self.store_error_in_db('sync_error', error_data)
        
        return error_data
    
    def log_data_quality_issue(self, bc_id: str, issue_type: str, 
                              field_name: str = None, issue_details: Dict = None):
        """Log data quality issues from BuildingConnected"""
        
        error_data = {
            'error_type': 'data_quality_issue',
            'bc_id': bc_id,
            'issue_type': issue_type,
            'field_name': field_name,
            'issue_details': issue_details,
            'timestamp': datetime.now(timezone.utc).isoformat()
        }
        
        self.app_logger.warning(f"📊 Data Quality Issue: {bc_id} - {issue_type} - {field_name}")
        
        # Store in database
        self.store_error_in_db('data_quality_issue', error_data)
        
        return error_data
    
    def log_authentication_issue(self, issue_type: str, token_info: Dict = None):
        """Log authentication-related issues"""
        
        error_data = {
            'error_type': 'authentication_issue',
            'issue_type': issue_type,
            'token_expires_at': token_info.get('expires_at') if token_info else None,
            'token_type': token_info.get('token_type') if token_info else None,
            'timestamp': datetime.now(timezone.utc).isoformat()
        }
        
        self.critical_logger.error(f"🔐 Authentication Issue: {issue_type}")
        self.send_critical_alert(f"BC Authentication Issue: {issue_type}", error_data)
        
        # Store in database
        self.store_error_in_db('authentication_issue', error_data)
        
        return error_data
    
    def log_api_success(self, operation: str, endpoint: str, 
                       opportunities_count: int = None, response_time_ms: int = None):
        """Log successful API operations"""
        
        success_data = {
            'success_type': 'api_success',
            'operation': operation,
            'endpoint': endpoint,
            'opportunities_count': opportunities_count,
            'response_time_ms': response_time_ms,
            'timestamp': datetime.now(timezone.utc).isoformat()
        }
        
        self.success_counters['api_calls'] += 1
        
        message = f"API Success: {operation} - {endpoint}"
        if opportunities_count is not None:
            message += f" - {opportunities_count} opportunities"
        if response_time_ms is not None:
            message += f" - {response_time_ms}ms"
            
        self.success_logger.info(message)
        
        # Store in database
        self.store_success_in_db('api_success', success_data)
        
        return success_data
    
    def log_database_success(self, operation: str, table: str = None, 
                           records_affected: int = None, record_id: int = None):
        """Log successful database operations"""
        
        success_data = {
            'success_type': 'database_success',
            'operation': operation,
            'table': table,
            'records_affected': records_affected,
            'record_id': record_id,
            'timestamp': datetime.now(timezone.utc).isoformat()
        }
        
        self.success_counters['database_operations'] += 1
        
        message = f"Database Success: {operation}"
        if table:
            message += f" - {table}"
        if records_affected is not None:
            message += f" - {records_affected} records"
        if record_id is not None:
            message += f" - ID: {record_id}"
            
        self.success_logger.info(message)
        
        # Store in database
        self.store_success_in_db('database_success', success_data)
        
        return success_data
    
    def log_project_created(self, bc_id: str, project_id: int, project_name: str = None):
        """Log successful project creation"""
        
        success_data = {
            'success_type': 'project_created',
            'bc_id': bc_id,
            'project_id': project_id,
            'project_name': project_name,
            'timestamp': datetime.now(timezone.utc).isoformat()
        }
        
        self.success_counters['projects_created'] += 1
        
        message = f"Project Created: {bc_id} -> Project ID: {project_id}"
        if project_name:
            message += f" - '{project_name}'"
            
        self.success_logger.info(message)
        
        # Store in database
        self.store_success_in_db('project_created', success_data)
        
        return success_data
    
    def log_project_updated(self, bc_id: str, project_id: int, 
                          changes_count: int = None, project_name: str = None):
        """Log successful project updates"""
        
        success_data = {
            'success_type': 'project_updated',
            'bc_id': bc_id,
            'project_id': project_id,
            'changes_count': changes_count,
            'project_name': project_name,
            'timestamp': datetime.now(timezone.utc).isoformat()
        }
        
        self.success_counters['projects_updated'] += 1
        
        message = f"Project Updated: {bc_id} -> Project ID: {project_id}"
        if project_name:
            message += f" - '{project_name}'"
        if changes_count is not None:
            message += f" - {changes_count} changes"
            
        self.success_logger.info(message)
        
        # Store in database
        self.store_success_in_db('project_updated', success_data)
        
        return success_data
    
    def log_change_tracked(self, bc_id: str, change_type: str, 
                          field_name: str = None, project_id: int = None):
        """Log successful change tracking"""
        
        success_data = {
            'success_type': 'change_tracked',
            'bc_id': bc_id,
            'project_id': project_id,
            'change_type': change_type,
            'field_name': field_name,
            'timestamp': datetime.now(timezone.utc).isoformat()
        }
        
        self.success_counters['changes_tracked'] += 1
        
        message = f"Change Tracked: {bc_id} - {change_type}"
        if field_name:
            message += f" - {field_name}"
        if project_id:
            message += f" - Project ID: {project_id}"
            
        self.success_logger.info(message)
        
        # Store in database
        self.store_success_in_db('change_tracked', success_data)
        
        return success_data
    
    def log_snapshot_saved(self, bc_id: str, data_hash: str):
        """Log successful snapshot saving"""
        
        success_data = {
            'success_type': 'snapshot_saved',
            'bc_id': bc_id,
            'data_hash': data_hash,
            'timestamp': datetime.now(timezone.utc).isoformat()
        }
        
        self.success_counters['snapshots_saved'] += 1
        
        message = f"Snapshot Saved: {bc_id} - Hash: {data_hash[:12]}..."
        self.success_logger.info(message)
        
        # Store in database
        self.store_success_in_db('snapshot_saved', success_data)
        
        return success_data
    
    def log_sync_completed(self, sync_id: int, stats: Dict):
        """Log successful sync completion with detailed statistics"""
        
        success_data = {
            'success_type': 'sync_completed',
            'sync_id': sync_id,
            'stats': stats,
            'timestamp': datetime.now(timezone.utc).isoformat()
        }
        
        message = f"Sync Completed: ID {sync_id} - "
        message += f"Opportunities: {stats.get('total_opportunities', 0)}, "
        message += f"New: {stats.get('new_projects', 0)}, "
        message += f"Updated: {stats.get('updated_projects', 0)}, "
        message += f"Errors: {stats.get('errors_count', 0)}, "
        message += f"Duration: {stats.get('duration_ms', 0)/1000:.1f}s"
        
        self.success_logger.info(message)
        
        # Store in database
        self.store_success_in_db('sync_completed', success_data)
        
        return success_data
    
    def store_error_in_db(self, error_type: str, error_data: Dict):
        """Store error information in database for analysis"""
        try:
            conn = psycopg2.connect(**self.db_config)
            cursor = conn.cursor()
            
            cursor.execute("""
                INSERT INTO bc_error_log (error_type, error_data, created_at)
                VALUES (%s, %s, NOW())
            """, (error_type, json.dumps(error_data)))
            
            conn.commit()
            conn.close()
            
        except Exception as e:
            # If database storage fails, write to backup file
            self.write_error_to_file('error_log_backup.json', {
                'error_type': error_type,
                'error_data': error_data,
                'db_storage_error': str(e),
                'timestamp': datetime.now(timezone.utc).isoformat()
            })
    
    def write_error_to_file(self, filename: str, error_data: Dict):
        """Write error to backup file when database is unavailable"""
        try:
            backup_file = self.logs_dir / filename
            
            # Read existing data
            existing_data = []
            if backup_file.exists():
                try:
                    with open(backup_file, 'r', encoding='utf-8') as f:
                        loaded = json.load(f)
                        if isinstance(loaded, list):
                            existing_data = loaded
                        elif isinstance(loaded, dict):
                            existing_data = [loaded]
                except Exception:
                    # Corrupted or malformed backup file; start fresh
                    existing_data = []
            
            # Add new error
            existing_data.append(error_data)
            
            # Keep only last 1000 errors to prevent file from growing too large
            if len(existing_data) > 1000:
                existing_data = existing_data[-1000:]
            
            # Write back to file
            with open(backup_file, 'w', encoding='utf-8') as f:
                json.dump(existing_data, f, indent=2, default=str)
                
        except Exception as e:
            print(f"Failed to write error to backup file: {e}")
    
    def store_success_in_db(self, success_type: str, success_data: Dict):
        """Store success information in database for analysis"""
        try:
            conn = psycopg2.connect(**self.db_config)
            cursor = conn.cursor()
            
            cursor.execute("""
                INSERT INTO bc_success_log (success_type, success_data, created_at)
                VALUES (%s, %s, NOW())
            """, (success_type, json.dumps(success_data)))
            
            conn.commit()
            conn.close()
            
        except Exception as e:
            # If database storage fails, write to backup file
            self.write_success_to_file('success_log_backup.json', {
                'success_type': success_type,
                'success_data': success_data,
                'db_storage_error': str(e),
                'timestamp': datetime.now(timezone.utc).isoformat()
            })
    
    def write_success_to_file(self, filename: str, success_data: Dict):
        """Write success to backup file when database is unavailable"""
        try:
            backup_file = self.logs_dir / filename
            
            # Read existing data
            existing_data = []
            if backup_file.exists():
                try:
                    with open(backup_file, 'r', encoding='utf-8') as f:
                        loaded = json.load(f)
                        if isinstance(loaded, list):
                            existing_data = loaded
                        elif isinstance(loaded, dict):
                            existing_data = [loaded]
                except Exception:
                    # Corrupted or malformed backup file; start fresh
                    existing_data = []
            
            # Add new success
            existing_data.append(success_data)
            
            # Keep only last 1000 successes to prevent file from growing too large
            if len(existing_data) > 1000:
                existing_data = existing_data[-1000:]
            
            # Write back to file
            with open(backup_file, 'w', encoding='utf-8') as f:
                json.dump(existing_data, f, indent=2, default=str)
                
        except Exception as e:
            print(f"Failed to write success to backup file: {e}")
    
    def get_success_summary(self, hours: int = 24) -> Dict:
        """Get success summary for the last N hours"""
        try:
            conn = psycopg2.connect(**self.db_config)
            cursor = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
            
            cursor.execute("""
                SELECT 
                    success_type,
                    COUNT(*) as count,
                    MAX(created_at) as last_occurrence
                FROM bc_success_log 
                WHERE created_at > NOW() - INTERVAL '%s hours'
                GROUP BY success_type
                ORDER BY count DESC
            """, (hours,))
            
            successes = cursor.fetchall()
            
            # Get total operations
            cursor.execute("""
                SELECT COUNT(*) as total_successes
                FROM bc_success_log 
                WHERE created_at > NOW() - INTERVAL '%s hours'
            """, (hours,))
            
            success_info = cursor.fetchone()
            
            conn.close()
            
            return {
                'period_hours': hours,
                'total_successes': success_info['total_successes'] if success_info else 0,
                'success_types': [dict(success) for success in successes],
                'current_session_counters': self.success_counters.copy(),
                'generated_at': datetime.now(timezone.utc).isoformat()
            }
            
        except Exception as e:
            self.app_logger.error(f"❌ Failed to get success summary: {e}")
            return {
                'error': str(e),
                'current_session_counters': self.success_counters.copy(),
                'generated_at': datetime.now(timezone.utc).isoformat()
            }
    
    def reset_session_counters(self):
        """Reset the session success counters"""
        old_counters = self.success_counters.copy()
        self.success_counters = {
            'api_calls': 0,
            'database_operations': 0,
            'projects_created': 0,
            'projects_updated': 0,
            'changes_tracked': 0,
            'snapshots_saved': 0
        }
        
        self.success_logger.info(f"Session counters reset. Previous session: {old_counters}")
        return old_counters
    
    def get_session_summary(self) -> Dict:
        """Get current session success summary"""
        return {
            'session_counters': self.success_counters.copy(),
            'session_started': datetime.now(timezone.utc).isoformat(),
            'total_operations': sum(self.success_counters.values())
        }
    
    def send_critical_alert(self, subject: str, error_data: Dict):
        """Send email alert for critical errors"""
        if not self.email_config['alert_emails'] or not self.email_config['smtp_user']:
            return  # Email not configured
        
        if not MimeText or not MimeMultipart:
            self.app_logger.warning("Email functionality not available - MimeText/MimeMultipart not imported")
            return
        
        try:
            # Create email message
            msg = MimeMultipart()
            msg['From'] = self.email_config['smtp_user']
            msg['To'] = ', '.join(self.email_config['alert_emails'])
            msg['Subject'] = f"🚨 CRM BC Integration Alert: {subject}"
            
            # Email body
            body = f"""
CRITICAL ERROR DETECTED IN BUILDINGCONNECTED INTEGRATION

Error Type: {error_data.get('error_type', 'Unknown')}
Timestamp: {error_data.get('timestamp', 'Unknown')}

Error Details:
{json.dumps(error_data, indent=2, default=str)}

Please check the CRM system and resolve this issue immediately.

This is an automated alert from the CRM BuildingConnected integration service.
            """
            
            msg.attach(MimeText(body, 'plain'))
            
            # Send email
            server = smtplib.SMTP(self.email_config['smtp_server'], self.email_config['smtp_port'])
            server.starttls()
            server.login(self.email_config['smtp_user'], self.email_config['smtp_password'])
            text = msg.as_string()
            server.sendmail(self.email_config['smtp_user'], self.email_config['alert_emails'], text)
            server.quit()
            
            self.app_logger.info(f"📧 Critical alert sent: {subject}")
            
        except Exception as e:
            self.app_logger.error(f"❌ Failed to send critical alert: {e}")
    
    def get_error_summary(self, hours: int = 24) -> Dict:
        """Get error summary for the last N hours"""
        try:
            conn = psycopg2.connect(**self.db_config)
            cursor = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
            
            cursor.execute("""
                SELECT 
                    error_type,
                    COUNT(*) as count,
                    MAX(created_at) as last_occurrence
                FROM bc_error_log 
                WHERE created_at > NOW() - INTERVAL '%s hours'
                GROUP BY error_type
                ORDER BY count DESC
            """, (hours,))
            
            errors = cursor.fetchall()
            
            # Get total sync operations
            cursor.execute("""
                SELECT COUNT(*) as total_syncs
                FROM bc_sync_log 
                WHERE started_at > NOW() - INTERVAL '%s hours'
            """, (hours,))
            
            sync_info = cursor.fetchone()
            
            conn.close()
            
            return {
                'period_hours': hours,
                'total_syncs': sync_info['total_syncs'] if sync_info else 0,
                'error_types': [dict(error) for error in errors],
                'total_errors': sum(error['count'] for error in errors),
                'generated_at': datetime.now(timezone.utc).isoformat()
            }
            
        except Exception as e:
            self.app_logger.error(f"❌ Failed to get error summary: {e}")
            return {
                'error': str(e),
                'generated_at': datetime.now(timezone.utc).isoformat()
            }
    
    def check_service_health(self) -> Dict:
        """Comprehensive health check of the BC integration service"""
        health_status = {
            'timestamp': datetime.now(timezone.utc).isoformat(),
            'overall_status': 'healthy',
            'checks': {}
        }
        
        # Check database connectivity
        try:
            conn = psycopg2.connect(**self.db_config)
            cursor = conn.cursor()
            cursor.execute("SELECT 1")
            conn.close()
            health_status['checks']['database'] = {'status': 'healthy', 'message': 'Database connection successful'}
        except Exception as e:
            health_status['checks']['database'] = {'status': 'unhealthy', 'message': str(e)}
            health_status['overall_status'] = 'unhealthy'
        
        # Check BC token validity
        try:
            token_file = Path('bc_token.json')
            if token_file.exists():
                with open(token_file, 'r') as f:
                    token_data = json.load(f)
                
                # Check if token is expired (if expires_at is available)
                if 'expires_at' in token_data:
                    expires_at = datetime.fromisoformat(token_data['expires_at'].replace('Z', '+00:00'))
                    if expires_at < datetime.now(timezone.utc):
                        health_status['checks']['bc_token'] = {'status': 'unhealthy', 'message': 'Token expired'}
                        health_status['overall_status'] = 'unhealthy'
                    else:
                        health_status['checks']['bc_token'] = {'status': 'healthy', 'message': 'Token valid'}
                else:
                    health_status['checks']['bc_token'] = {'status': 'warning', 'message': 'Token exists but no expiry info'}
            else:
                health_status['checks']['bc_token'] = {'status': 'unhealthy', 'message': 'No BC token found'}
                health_status['overall_status'] = 'unhealthy'
        except Exception as e:
            health_status['checks']['bc_token'] = {'status': 'unhealthy', 'message': f'Token check failed: {e}'}
            health_status['overall_status'] = 'unhealthy'
        
        # Check recent sync performance
        try:
            conn = psycopg2.connect(**self.db_config)
            cursor = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
            
            cursor.execute("""
                SELECT status, COUNT(*) as count
                FROM bc_sync_log 
                WHERE started_at > NOW() - INTERVAL '24 hours'
                GROUP BY status
            """)
            
            sync_stats = {row['status']: row['count'] for row in cursor.fetchall()}
            
            failed_syncs = sync_stats.get('failed', 0)
            total_syncs = sum(sync_stats.values())
            
            if total_syncs == 0:
                health_status['checks']['sync_performance'] = {'status': 'warning', 'message': 'No syncs in last 24 hours'}
            elif failed_syncs / total_syncs > 0.5:  # More than 50% failure rate
                health_status['checks']['sync_performance'] = {'status': 'unhealthy', 'message': f'High failure rate: {failed_syncs}/{total_syncs}'}
                health_status['overall_status'] = 'unhealthy'
            else:
                health_status['checks']['sync_performance'] = {'status': 'healthy', 'message': f'Sync success rate: {total_syncs - failed_syncs}/{total_syncs}'}
            
            conn.close()
            
        except Exception as e:
            health_status['checks']['sync_performance'] = {'status': 'unhealthy', 'message': f'Performance check failed: {e}'}
            health_status['overall_status'] = 'unhealthy'
        
        return health_status

# Global error logger instance
bc_error_logger = BCErrorLogger()

# Convenience functions for easy use
def log_api_error(error_type: str, endpoint: str, **kwargs):
    return bc_error_logger.log_api_error(error_type, endpoint, **kwargs)

def log_database_error(operation: str, **kwargs):
    return bc_error_logger.log_database_error(operation, **kwargs)

def log_sync_error(sync_id: int, error_phase: str, **kwargs):
    return bc_error_logger.log_sync_error(sync_id, error_phase, **kwargs)

def log_data_quality_issue(bc_id: str, issue_type: str, **kwargs):
    return bc_error_logger.log_data_quality_issue(bc_id, issue_type, **kwargs)

def log_authentication_issue(issue_type: str, **kwargs):
    return bc_error_logger.log_authentication_issue(issue_type, **kwargs)

def get_error_summary(hours: int = 24):
    return bc_error_logger.get_error_summary(hours)

def get_success_summary(hours: int = 24):
    return bc_error_logger.get_success_summary(hours)

def get_session_summary():
    return bc_error_logger.get_session_summary()

def log_api_success(operation: str, endpoint: str, **kwargs):
    return bc_error_logger.log_api_success(operation, endpoint, **kwargs)

def log_database_success(operation: str, **kwargs):
    return bc_error_logger.log_database_success(operation, **kwargs)

def log_project_created(bc_id: str, project_id: int, project_name: str = None, **kwargs):
    return bc_error_logger.log_project_created(
        bc_id,
        project_id,
        project_name=project_name,
        **kwargs,
    )

def log_project_updated(bc_id: str, project_id: int, changes_count: int = None, project_name: str = None, **kwargs):
    return bc_error_logger.log_project_updated(
        bc_id,
        project_id,
        changes_count=changes_count,
        project_name=project_name,
        **kwargs,
    )

def log_change_tracked(bc_id: str, change_type: str, **kwargs):
    return bc_error_logger.log_change_tracked(bc_id, change_type, **kwargs)

def log_snapshot_saved(bc_id: str, data_hash: str):
    return bc_error_logger.log_snapshot_saved(bc_id, data_hash)

def log_sync_completed(sync_id: int, stats: Dict):
    return bc_error_logger.log_sync_completed(sync_id, stats)

def check_service_health():
    return bc_error_logger.check_service_health()

if __name__ == "__main__":
    # Command line interface for error monitoring
    import sys
    
    if len(sys.argv) > 1:
        command = sys.argv[1]
        
        if command == 'summary':
            hours = int(sys.argv[2]) if len(sys.argv) > 2 else 24
            summary = get_error_summary(hours)
            print("🔴 ERROR SUMMARY:")
            print(json.dumps(summary, indent=2, default=str))
        
        elif command == 'success':
            hours = int(sys.argv[2]) if len(sys.argv) > 2 else 24
            summary = get_success_summary(hours)
            print("🟢 SUCCESS SUMMARY:")
            print(json.dumps(summary, indent=2, default=str))
        
        elif command == 'session':
            summary = get_session_summary()
            print("📊 CURRENT SESSION SUMMARY:")
            print(json.dumps(summary, indent=2, default=str))
        
        elif command == 'combined':
            hours = int(sys.argv[2]) if len(sys.argv) > 2 else 24
            error_summary = get_error_summary(hours)
            success_summary = get_success_summary(hours)
            combined = {
                'period_hours': hours,
                'errors': error_summary,
                'successes': success_summary,
                'success_rate': 0 if (error_summary.get('total_errors', 0) + success_summary.get('total_successes', 0)) == 0 
                              else success_summary.get('total_successes', 0) / (error_summary.get('total_errors', 0) + success_summary.get('total_successes', 0)) * 100
            }
            print("📊 COMBINED OPERATIONS SUMMARY:")
            print(json.dumps(combined, indent=2, default=str))
        
        elif command == 'health':
            health = check_service_health()
            print(json.dumps(health, indent=2, default=str))
        
        elif command == 'test':
            # Test all loggers
            print("Testing error and success loggers...")
            log_api_error("test_api_error", "/test/endpoint", status_code=500)
            log_database_error("test_operation", table="test_table")
            log_data_quality_issue("test_bc_id", "missing_required_field", field_name="test_field")
            
            # Test success loggers
            log_api_success("test_fetch", "/test/endpoint", opportunities_count=5, response_time_ms=250)
            log_database_success("test_insert", table="test_table", records_affected=1, record_id=123)
            log_project_created("test_bc_123", 456, project_name="Test Project")
            log_change_tracked("test_bc_123", "created", project_id=456)
            log_snapshot_saved("test_bc_123", "abc123def456")
            
            print("Test logs created successfully!")
            print("📊 Current session summary:")
            session = get_session_summary()
            print(json.dumps(session, indent=2, default=str))
        
        else:
            print("Usage: python bc_error_logger.py [summary|success|session|combined|health|test] [hours]")
            print("")
            print("Commands:")
            print("  summary [hours]  - Show error summary (default: 24 hours)")
            print("  success [hours]  - Show success summary (default: 24 hours)")
            print("  session          - Show current session counters")
            print("  combined [hours] - Show combined error/success summary")
            print("  health           - Run system health check")
            print("  test             - Test all loggers")
    else:
        print("BuildingConnected Error Logger")
        print("Usage: python bc_error_logger.py [summary|health|test] [hours]")
