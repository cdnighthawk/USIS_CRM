#!/usr/bin/env python3
"""
BuildingConnected Integration Monitoring Dashboard
Web-based dashboard for monitoring BC polling service status and errors
"""

from flask import Flask, jsonify, render_template_string, request
import json
import os
import psycopg2
import psycopg2.extras
from datetime import datetime, timezone, timedelta
from bc_error_logger import check_service_health, get_error_summary
from pathlib import Path

app = Flask(__name__)

# Database configuration
DB_CONFIG = {
    "host": os.getenv('DB_HOST', 'localhost'),
    "port": os.getenv('DB_PORT', 5432),
    "database": os.getenv('DB_NAME', 'crmdb'),
    "user": os.getenv('DB_USER', 'postgres'),
    "password": os.getenv('DB_PASSWORD', 'password')
}

@app.route('/')
def dashboard():
    """Main dashboard page"""
    return render_template_string(DASHBOARD_HTML)

@app.route('/api/health')
def api_health():
    """Health check endpoint"""
    try:
        health = check_service_health()
        return jsonify(health)
    except Exception as e:
        return jsonify({
            'error': str(e),
            'overall_status': 'error',
            'timestamp': datetime.now(timezone.utc).isoformat()
        }), 500

@app.route('/api/errors')
def api_errors():
    """Error summary endpoint"""
    try:
        hours = request.args.get('hours', 24, type=int)
        errors = get_error_summary(hours)
        return jsonify(errors)
    except Exception as e:
        return jsonify({
            'error': str(e),
            'timestamp': datetime.now(timezone.utc).isoformat()
        }), 500

@app.route('/api/sync-stats')
def api_sync_stats():
    """Sync statistics endpoint"""
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        
        # Get recent sync statistics
        cursor.execute("""
            SELECT 
                sync_id,
                sync_type,
                status,
                started_at,
                completed_at,
                total_opportunities,
                new_projects,
                updated_projects,
                errors_count,
                sync_duration_ms,
                api_response_time_ms
            FROM bc_sync_log 
            ORDER BY started_at DESC 
            LIMIT 20
        """)
        
        recent_syncs = [dict(sync) for sync in cursor.fetchall()]
        
        # Get aggregate statistics
        cursor.execute("""
            SELECT 
                COUNT(*) as total_syncs,
                COUNT(CASE WHEN status = 'completed' THEN 1 END) as successful_syncs,
                COUNT(CASE WHEN status = 'failed' THEN 1 END) as failed_syncs,
                AVG(CASE WHEN status = 'completed' THEN sync_duration_ms END) as avg_duration_ms,
                SUM(CASE WHEN status = 'completed' THEN total_opportunities ELSE 0 END) as total_opportunities_processed,
                SUM(CASE WHEN status = 'completed' THEN new_projects ELSE 0 END) as total_new_projects,
                SUM(CASE WHEN status = 'completed' THEN updated_projects ELSE 0 END) as total_updated_projects
            FROM bc_sync_log 
            WHERE started_at > NOW() - INTERVAL '7 days'
        """)
        
        stats = dict(cursor.fetchone())
        
        conn.close()
        
        return jsonify({
            'recent_syncs': recent_syncs,
            'weekly_stats': stats,
            'timestamp': datetime.now(timezone.utc).isoformat()
        })
        
    except Exception as e:
        return jsonify({
            'error': str(e),
            'timestamp': datetime.now(timezone.utc).isoformat()
        }), 500

@app.route('/api/recent-changes')
def api_recent_changes():
    """Recent project changes endpoint"""
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        
        limit = request.args.get('limit', 50, type=int)
        
        cursor.execute("""
            SELECT 
                bc_id,
                project_id,
                change_type,
                field_name,
                old_value,
                new_value,
                change_source,
                detected_at
            FROM bc_project_changes 
            ORDER BY detected_at DESC 
            LIMIT %s
        """, (limit,))
        
        changes = [dict(change) for change in cursor.fetchall()]
        conn.close()
        
        return jsonify({
            'changes': changes,
            'timestamp': datetime.now(timezone.utc).isoformat()
        })
        
    except Exception as e:
        return jsonify({
            'error': str(e),
            'timestamp': datetime.now(timezone.utc).isoformat()
        }), 500

@app.route('/api/projects-summary')
def api_projects_summary():
    """Projects summary endpoint"""
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        
        # Get BC projects summary
        cursor.execute("""
            SELECT 
                COUNT(*) as total_bc_projects,
                COUNT(CASE WHEN submission_state = 'SUBMITTED' THEN 1 END) as submitted,
                COUNT(CASE WHEN submission_state = 'SUBMITTING' THEN 1 END) as submitting,
                COUNT(CASE WHEN submission_state = 'NOT_SUBMITTING' THEN 1 END) as not_submitting,
                COUNT(CASE WHEN submission_state = 'UNDECIDED' THEN 1 END) as undecided,
                COUNT(CASE WHEN due_date IS NOT NULL AND due_date::date = CURRENT_DATE THEN 1 END) as due_today,
                COUNT(CASE WHEN due_date IS NOT NULL AND due_date::date < CURRENT_DATE THEN 1 END) as overdue
            FROM projects 
            WHERE bc_id IS NOT NULL AND source = 'building_connected'
        """)
        
        summary = dict(cursor.fetchone())
        
        # Get recent projects
        cursor.execute("""
            SELECT 
                project_id,
                name,
                bc_id,
                client,
                submission_state,
                due_date,
                location_city,
                location_state,
                created_at,
                updated_at
            FROM projects 
            WHERE bc_id IS NOT NULL AND source = 'building_connected'
            ORDER BY updated_at DESC 
            LIMIT 10
        """)
        
        recent_projects = [dict(project) for project in cursor.fetchall()]
        
        conn.close()
        
        return jsonify({
            'summary': summary,
            'recent_projects': recent_projects,
            'timestamp': datetime.now(timezone.utc).isoformat()
        })
        
    except Exception as e:
        return jsonify({
            'error': str(e),
            'timestamp': datetime.now(timezone.utc).isoformat()
        }), 500

# HTML Dashboard Template
DASHBOARD_HTML = """
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>BC Integration Dashboard</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; padding: 20px; }
        .header { background: white; padding: 20px; border-radius: 8px; margin-bottom: 20px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .header h1 { color: #333; margin-bottom: 5px; }
        .header .subtitle { color: #666; }
        .status-badge { display: inline-block; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 600; }
        .status-healthy { background: #e6f7e6; color: #2d5a2d; }
        .status-unhealthy { background: #ffe6e6; color: #cc0000; }
        .status-warning { background: #fff3cd; color: #856404; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px; margin-bottom: 20px; }
        .card { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .card h3 { margin-bottom: 15px; color: #333; }
        .metric { margin-bottom: 10px; }
        .metric-label { color: #666; font-size: 14px; }
        .metric-value { font-size: 24px; font-weight: 600; color: #333; }
        .refresh-btn { background: #007bff; color: white; border: none; padding: 8px 16px; border-radius: 4px; cursor: pointer; }
        .refresh-btn:hover { background: #0056b3; }
        .error { color: #cc0000; }
        .loading { color: #666; }
        table { width: 100%; border-collapse: collapse; }
        th, td { text-align: left; padding: 8px; border-bottom: 1px solid #ddd; }
        th { background: #f8f9fa; font-weight: 600; }
        .time { color: #666; font-size: 12px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🏗️ BuildingConnected Integration Dashboard</h1>
            <p class="subtitle">Real-time monitoring for CRM BC integration service</p>
            <button class="refresh-btn" onclick="refreshAll()">🔄 Refresh All</button>
        </div>

        <div class="grid">
            <div class="card">
                <h3>🏥 System Health</h3>
                <div id="health-status">Loading...</div>
            </div>

            <div class="card">
                <h3>📊 Sync Statistics</h3>
                <div id="sync-stats">Loading...</div>
            </div>

            <div class="card">
                <h3>⚠️ Recent Errors</h3>
                <div id="error-summary">Loading...</div>
            </div>

            <div class="card">
                <h3>📋 Projects Summary</h3>
                <div id="projects-summary">Loading...</div>
            </div>
        </div>

        <div class="grid">
            <div class="card">
                <h3>🔄 Recent Sync Operations</h3>
                <div id="recent-syncs">Loading...</div>
            </div>

            <div class="card">
                <h3>📝 Recent Changes</h3>
                <div id="recent-changes">Loading...</div>
            </div>
        </div>
    </div>

    <script>
        // Auto-refresh every 30 seconds
        setInterval(refreshAll, 30000);

        function refreshAll() {
            loadHealth();
            loadSyncStats();
            loadErrors();
            loadProjectsSummary();
            loadRecentChanges();
        }

        function loadHealth() {
            fetch('/api/health')
                .then(response => response.json())
                .then(data => {
                    const status = data.overall_status || 'unknown';
                    const badgeClass = status === 'healthy' ? 'status-healthy' : 
                                     status === 'unhealthy' ? 'status-unhealthy' : 'status-warning';
                    
                    let html = `<span class="status-badge ${badgeClass}">${status.toUpperCase()}</span><br><br>`;
                    
                    if (data.checks) {
                        for (const [check, result] of Object.entries(data.checks)) {
                            const checkBadge = result.status === 'healthy' ? 'status-healthy' : 
                                             result.status === 'unhealthy' ? 'status-unhealthy' : 'status-warning';
                            html += `<div><strong>${check}:</strong> <span class="status-badge ${checkBadge}">${result.status}</span><br>`;
                            html += `<small>${result.message}</small></div><br>`;
                        }
                    }
                    
                    html += `<div class="time">Last updated: ${new Date(data.timestamp).toLocaleString()}</div>`;
                    document.getElementById('health-status').innerHTML = html;
                })
                .catch(error => {
                    document.getElementById('health-status').innerHTML = `<div class="error">Error loading health status: ${error}</div>`;
                });
        }

        function loadSyncStats() {
            fetch('/api/sync-stats')
                .then(response => response.json())
                .then(data => {
                    if (data.error) {
                        document.getElementById('sync-stats').innerHTML = `<div class="error">Error: ${data.error}</div>`;
                        return;
                    }
                    
                    const stats = data.weekly_stats;
                    const successRate = stats.total_syncs > 0 ? ((stats.successful_syncs / stats.total_syncs) * 100).toFixed(1) : 0;
                    
                    let html = `
                        <div class="metric">
                            <div class="metric-label">Success Rate (7 days)</div>
                            <div class="metric-value">${successRate}%</div>
                        </div>
                        <div class="metric">
                            <div class="metric-label">Total Syncs</div>
                            <div class="metric-value">${stats.total_syncs || 0}</div>
                        </div>
                        <div class="metric">
                            <div class="metric-label">Projects Created</div>
                            <div class="metric-value">${stats.total_new_projects || 0}</div>
                        </div>
                        <div class="metric">
                            <div class="metric-label">Projects Updated</div>
                            <div class="metric-value">${stats.total_updated_projects || 0}</div>
                        </div>
                    `;
                    
                    if (stats.avg_duration_ms) {
                        html += `
                            <div class="metric">
                                <div class="metric-label">Avg Duration</div>
                                <div class="metric-value">${(stats.avg_duration_ms / 1000).toFixed(1)}s</div>
                            </div>
                        `;
                    }
                    
                    document.getElementById('sync-stats').innerHTML = html;
                })
                .catch(error => {
                    document.getElementById('sync-stats').innerHTML = `<div class="error">Error loading sync stats: ${error}</div>`;
                });
        }

        function loadErrors() {
            fetch('/api/errors?hours=24')
                .then(response => response.json())
                .then(data => {
                    if (data.error) {
                        document.getElementById('error-summary').innerHTML = `<div class="error">Error: ${data.error}</div>`;
                        return;
                    }
                    
                    let html = `<div class="metric">
                        <div class="metric-label">Total Errors (24h)</div>
                        <div class="metric-value">${data.total_errors || 0}</div>
                    </div>`;
                    
                    if (data.error_types && data.error_types.length > 0) {
                        html += '<br><strong>Error Types:</strong><br>';
                        data.error_types.forEach(error => {
                            html += `<div style="margin-bottom: 5px;">
                                <strong>${error.error_type}:</strong> ${error.count}
                                <div class="time">Last: ${new Date(error.last_occurrence).toLocaleString()}</div>
                            </div>`;
                        });
                    }
                    
                    document.getElementById('error-summary').innerHTML = html;
                })
                .catch(error => {
                    document.getElementById('error-summary').innerHTML = `<div class="error">Error loading error summary: ${error}</div>`;
                });
        }

        function loadProjectsSummary() {
            fetch('/api/projects-summary')
                .then(response => response.json())
                .then(data => {
                    if (data.error) {
                        document.getElementById('projects-summary').innerHTML = `<div class="error">Error: ${data.error}</div>`;
                        return;
                    }
                    
                    const summary = data.summary;
                    let html = `
                        <div class="metric">
                            <div class="metric-label">Total BC Projects</div>
                            <div class="metric-value">${summary.total_bc_projects || 0}</div>
                        </div>
                        <div class="metric">
                            <div class="metric-label">Submitted</div>
                            <div class="metric-value">${summary.submitted || 0}</div>
                        </div>
                        <div class="metric">
                            <div class="metric-label">Due Today</div>
                            <div class="metric-value">${summary.due_today || 0}</div>
                        </div>
                        <div class="metric">
                            <div class="metric-label">Overdue</div>
                            <div class="metric-value" style="color: ${summary.overdue > 0 ? '#cc0000' : '#333'}">${summary.overdue || 0}</div>
                        </div>
                    `;
                    
                    document.getElementById('projects-summary').innerHTML = html;
                })
                .catch(error => {
                    document.getElementById('projects-summary').innerHTML = `<div class="error">Error loading projects summary: ${error}</div>`;
                });
        }

        function loadRecentChanges() {
            fetch('/api/recent-changes?limit=10')
                .then(response => response.json())
                .then(data => {
                    if (data.error) {
                        document.getElementById('recent-changes').innerHTML = `<div class="error">Error: ${data.error}</div>`;
                        return;
                    }
                    
                    if (data.changes && data.changes.length > 0) {
                        let html = '<table><tr><th>BC ID</th><th>Type</th><th>Field</th><th>Time</th></tr>';
                        data.changes.slice(0, 5).forEach(change => {
                            html += `<tr>
                                <td>${change.bc_id}</td>
                                <td>${change.change_type}</td>
                                <td>${change.field_name || 'N/A'}</td>
                                <td class="time">${new Date(change.detected_at).toLocaleString()}</td>
                            </tr>`;
                        });
                        html += '</table>';
                        document.getElementById('recent-changes').innerHTML = html;
                    } else {
                        document.getElementById('recent-changes').innerHTML = 'No recent changes found.';
                    }
                })
                .catch(error => {
                    document.getElementById('recent-changes').innerHTML = `<div class="error">Error loading recent changes: ${error}</div>`;
                });
        }

        // Load initial data
        refreshAll();
    </script>
</body>
</html>
"""

if __name__ == '__main__':
    print("🌐 Starting BC Integration Monitoring Dashboard...")
    print("📊 Dashboard will be available at: http://localhost:5000")
    print("💡 Press Ctrl+C to stop")
    
    app.run(host='0.0.0.0', port=5000, debug=False)
