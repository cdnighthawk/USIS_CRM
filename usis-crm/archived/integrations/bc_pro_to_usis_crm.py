import requests
from requests_oauthlib import OAuth2Session
import psycopg2
import json
import os
import argparse
import logging
import traceback
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
import threading
import time
import urllib.parse
import socket
import selectors
from datetime import datetime, timedelta
from flask import Flask, render_template_string, jsonify

# Setup logging
LOG_DIR = r"D:\CRM-New\usis-crm\Logs"
JSON_DIR = r"D:\CRM-New\usis-crm\JSON"
os.makedirs(LOG_DIR, exist_ok=True)
os.makedirs(JSON_DIR, exist_ok=True)

# General log for all activities
logging.basicConfig(
    filename=os.path.join(LOG_DIR, 'bc_api.log'),
    level=logging.DEBUG,
    format='%(asctime)s - %(levelname)s - %(message)s',
    force=True
)

# Error-specific log
error_handler = logging.FileHandler(os.path.join(LOG_DIR, 'error.log'))
error_handler.setLevel(logging.ERROR)
error_handler.setFormatter(logging.Formatter('%(asctime)s - %(levelname)s - %(message)s\n%(pathname)s:%(lineno)d\n%(exc_info)s'))
logging.getLogger().addHandler(error_handler)

# Configuration
CLIENT_ID = os.getenv('BC_CLIENT_ID', 'jgQF5fUkWTLtjAYgipB7iJa1bNkq79xlppWRO1lDVGGex24f')
CLIENT_SECRET = os.getenv('BC_CLIENT_SECRET', 'd2EWISY2R8rxuK8AW1hgAybeC2o1xPS92gCIxhdWXAQ8hio0TcaH5K6glIDYNNH4')
REDIRECT_URI = 'http://localhost:8081/callback'
AUTH_URL = 'https://developer.api.autodesk.com/authentication/v2/authorize'
TOKEN_URL = 'https://developer.api.autodesk.com/authentication/v2/token'
BC_API_URL = 'https://developer.api.autodesk.com/construction/buildingconnected/v2/'
SCOPE = ['data:read', 'data:write']
TOKEN_FILE = os.path.join(LOG_DIR, 'bc_tokens.json')
LAST_SEARCH_FILE = os.path.join(LOG_DIR, 'last_search.txt')
DB_CONFIG = {
    "dbname": "CRMDB",
    "user": "postgres",
    "password": "password",
    "host": "localhost",
    "port": "5432",
    "options": "-c search_path=public"
}

# Time window for automatic runs (6 PM to 6 AM)
START_HOUR = 18
END_HOUR = 6

# Flask app
app = Flask(__name__)

def load_filter_settings():
    """Load auto-filter settings from database"""
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        cursor.execute("SELECT setting_type, value FROM bc_filter_settings")
        settings = cursor.fetchall()
        conn.close()
        return {
            "auto_accept_gcs": [row[1] for row in settings if row[0] == 'auto_accept_gcs'],
            "auto_decline_gcs": [row[1] for row in settings if row[0] == 'auto_decline_gcs'],
            "no_work_states": [row[1] for row in settings if row[0] == 'no_work_states']
        }
    except Exception as e:
        logging.error("Failed to load filter settings: %s", str(e), exc_info=True)
        return {"auto_accept_gcs": [], "auto_decline_gcs": [], "no_work_states": []}

class RedirectHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            self.send_response(200)
            self.send_header('Content-type', 'text/html')
            self.end_headers()
            query = self.path.split('?', 1)[1] if '?' in self.path else ''
            code = query.split('code=')[1].split('&')[0] if 'code=' in query else ''
            error = query.split('error=')[1].split('&')[0] if 'error=' in query else ''
            self.server.auth_code = code
            self.server.auth_error = error
            self.wfile.write(b"Authorization code captured. You can close this page.")
            if code:
                logging.info("Captured authorization code: %s", code)
            if error:
                logging.error("Redirect error: %s", error, exc_info=True)
        except Exception as e:
            logging.error("Error handling redirect request: %s", str(e), exc_info=True)
            self.send_response(500)
            self.end_headers()
            self.wfile.write(f"Error handling redirect: {str(e)}".encode())

def start_server(timeout=120):
    port = 8081
    retries = 3
    server = None
    selector = None
    for attempt in range(retries):
        try:
            server = HTTPServer(('localhost', port), RedirectHandler)
            server.auth_code = None
            server.auth_error = None
            selector = selectors.DefaultSelector()
            selector.register(server, selectors.EVENT_READ)
            server_thread = threading.Thread(target=server.serve_forever, args=(0.5,))
            server_thread.daemon = True
            server_thread.start()
            logging.info(f"Local server started on http://localhost:{port}/callback")
            start_time = time.time()
            while time.time() - start_time < timeout and not (server.auth_code or server.auth_error):
                events = selector.select(timeout=1)
                for key, _ in events:
                    server.handle_request()
                    if server.auth_code or server.auth_error:
                        break
                if server.auth_code or server.auth_error:
                    break
            auth_code = server.auth_code
            auth_error = server.auth_error
            if auth_error:
                raise ValueError(f"Redirect failed with error: {auth_error}")
            if not auth_code:
                raise ValueError("No authorization code received from server.")
            return auth_code
        except socket.error as e:
            logging.error("Socket error on port %d, attempt %d: %s", port, attempt + 1, str(e), exc_info=True)
            if '10013' in str(e):
                logging.error(f"Unable to bind to port {port} (WinError 10013). Ensure port is not reserved or in use.")
            if attempt == retries - 1:
                raise ValueError(f"Failed to start server on port {port} after {retries} attempts.")
            time.sleep(2)
        except Exception as e:
            logging.error("Unexpected error starting server: %s", str(e), exc_info=True)
            raise
        finally:
            if server:
                try:
                    server.shutdown()
                    server.server_close()
                    if selector:
                        selector.unregister(server)
                        selector.close()
                    server.socket.close()
                    server_thread.join(timeout=1)
                    logging.debug("Server and socket closed successfully")
                except Exception as e:
                    logging.warning("Error closing server: %s", str(e), exc_info=True)
    raise ValueError(f"Failed to start server on port {port} after {retries} attempts.")

def save_tokens(tokens):
    try:
        os.makedirs(os.path.dirname(TOKEN_FILE), exist_ok=True)
        with open(TOKEN_FILE, 'w') as f:
            json.dump(tokens, f)
        logging.info("Tokens saved to %s", TOKEN_FILE)
    except Exception as e:
        logging.error("Failed to save tokens to %s: %s", TOKEN_FILE, str(e), exc_info=True)
        raise

def load_tokens():
    try:
        if os.path.exists(TOKEN_FILE):
            with open(TOKEN_FILE, 'r') as f:
                logging.debug("Loading tokens from %s", TOKEN_FILE)
                return json.load(f)
        return None
    except Exception as e:
        logging.error("Failed to load tokens from %s: %s", TOKEN_FILE, str(e), exc_info=True)
        return None

def refresh_access_token(oauth, refresh_token):
    try:
        logging.debug("Attempting to refresh access token")
        tokens = oauth.refresh_token(
            TOKEN_URL,
            refresh_token=refresh_token,
            client_id=CLIENT_ID,
            client_secret=CLIENT_SECRET
        )
        save_tokens(tokens)
        logging.info("Access token refreshed successfully")
        return tokens['access_token']
    except Exception as e:
        logging.error("Token refresh failed: %s", str(e), exc_info=True)
        raise

def check_network_connectivity():
    try:
        logging.debug("Checking network connectivity to https://www.google.com")
        response = requests.get('https://www.google.com', timeout=5)
        response.raise_for_status()
        return True
    except requests.RequestException as e:
        logging.error("Network connectivity check failed: %s", str(e), exc_info=True)
        return False

def get_access_token():
    if not check_network_connectivity():
        logging.error("No network connectivity")
        raise ValueError("No network connectivity. Please check your internet connection.")
    tokens = load_tokens()
    oauth = OAuth2Session(CLIENT_ID, redirect_uri=REDIRECT_URI, scope=SCOPE)
    if tokens and 'refresh_token' in tokens:
        try:
            return refresh_access_token(oauth, tokens['refresh_token'])
        except Exception as e:
            logging.info("Refresh token invalid, starting new auth flow: %s", str(e))
    authorization_url, state = oauth.authorization_url(AUTH_URL)
    logging.info("Opening browser for authorization: %s", authorization_url)
    webbrowser.open(authorization_url)
    try:
        auth_code = start_server(timeout=120)
        logging.info("Received auth code from server: %s", auth_code)
    except ValueError as e:
        logging.error("Failed to start local server: %s", str(e), exc_info=True)
        auth_code_input = input('Paste the authorization code or full redirect URL: ').strip()
        if 'code=' in auth_code_input:
            auth_code = auth_code_input.split('code=')[1].split('&')[0]
        elif 'error=' in auth_code_input:
            error = auth_code_input.split('error=')[1].split('&')[0]
            logging.error("Redirect URL contains error: %s", error, exc_info=True)
            raise ValueError(f"Redirect URL contains error: {error}")
        else:
            auth_code = auth_code_input
        if not auth_code:
            logging.error("No authorization code provided")
            raise ValueError("No authorization code provided.")
    try:
        tokens = oauth.fetch_token(
            TOKEN_URL,
            client_secret=CLIENT_SECRET,
            code=auth_code
        )
        save_tokens(tokens)
        return tokens['access_token']
    except Exception as e:
        logging.error("Token fetch failed: %s", str(e), exc_info=True)
        raise ValueError(f"Failed to fetch token: {str(e)}")

def is_within_time_window():
    try:
        current_time = datetime.now().time()
        current_hour = current_time.hour
        result = current_hour >= START_HOUR or current_hour < END_HOUR
        logging.debug("Time window check: current_hour=%d, result=%s", current_hour, result)
        return result
    except Exception as e:
        logging.error("Error in time window check: %s", str(e), exc_info=True)
        return False

def get_last_search_time():
    try:
        if os.path.exists(LAST_SEARCH_FILE):
            with open(LAST_SEARCH_FILE, 'r') as f:
                return datetime.fromisoformat(f.read().strip())
        return datetime.now() - timedelta(days=1)
    except Exception as e:
        logging.error("Failed to read last search time from %s: %s", LAST_SEARCH_FILE, str(e), exc_info=True)
        return datetime.now() - timedelta(days=1)

def save_last_search_time():
    try:
        with open(LAST_SEARCH_FILE, 'w') as f:
            f.write(datetime.now().isoformat())
        logging.info("Saved last search time to %s", LAST_SEARCH_FILE)
    except Exception as e:
        logging.error("Failed to save last search time to %s: %s", LAST_SEARCH_FILE, str(e), exc_info=True)

def fetch_undecided_projects(access_token, last_search_time):
    headers = {'Authorization': f'Bearer {access_token}', 'Content-Type': 'application/json'}
    all_data = []
    page_count = 0
    total_records = 0
    max_retries = 3
    url = f'{BC_API_URL}opportunities?submissionState=undecided&updated_at_gte={last_search_time.isoformat()}&limit=100'
    logging.debug("Fetching undecided opportunities from %s", url)
    
    try:
        while url:
            for attempt in range(max_retries):
                try:
                    response = requests.get(url, headers=headers, timeout=30)
                    if response.status_code == 429:
                        retry_after = int(response.headers.get('Retry-After', 60)) or 60
                        logging.warning(f"Rate limit hit, waiting {retry_after} seconds (attempt {attempt + 1}/{max_retries})")
                        time.sleep(retry_after)
                        continue
                    response.raise_for_status()
                    break
                except requests.RequestException as e:
                    logging.error("API request failed for %s: %s", url, str(e), exc_info=True)
                    if attempt == max_retries - 1:
                        raise
            else:
                logging.error("Max retries reached for URL %s due to rate limiting", url, exc_info=True)
                raise ValueError(f"Max retries reached due to rate limiting on page {page_count + 1}")
            
            data = response.json()
            page_count += 1
            projects = [item for item in data.get('results', []) if isinstance(item, dict)]
            all_data.extend(projects)
            total_records += len(projects)
            logging.info("Page %d: Fetched %d undecided opportunities", page_count, len(projects))
            
            intermediate_file = os.path.join(JSON_DIR, f"intermediate_opportunities_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json")
            try:
                with open(intermediate_file, 'w', encoding='utf-8') as f:
                    json.dump({'results': all_data}, f, indent=4)
                logging.info("Saved intermediate results to %s with %d opportunities", intermediate_file, len(all_data))
            except Exception as e:
                logging.error("Failed to save intermediate JSON to %s: %s", intermediate_file, str(e), exc_info=True)
            
            url = data.get('pagination', {}).get('nextUrl', '')
            if url and not url.startswith('http'):
                url = f"https://developer.api.autodesk.com{url}"
            logging.debug("Next page URL: %s", url)
        
        logging.info("Total undecided opportunities fetched: %d across %d pages", total_records, page_count)
        return {'results': all_data}
    except Exception as e:
        logging.error("Error fetching undecided opportunities: %s", str(e), exc_info=True)
        raise

def save_to_postgres(projects):
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS projects (
                project_id VARCHAR PRIMARY KEY,
                name VARCHAR,
                number VARCHAR,
                client VARCHAR,
                status VARCHAR,
                submission_state VARCHAR DEFAULT 'UNDECIDED',
                outcome_state VARCHAR,
                priority VARCHAR,
                due_date TIMESTAMP,
                due_at TIMESTAMP,
                rom DECIMAL,
                win_probability DECIMAL,
                location VARCHAR,
                location_city VARCHAR,
                location_state VARCHAR,
                trade_name VARCHAR,
                market_sector VARCHAR,
                architect VARCHAR,
                engineer VARCHAR,
                property_owner VARCHAR,
                project_information TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                invited_at TIMESTAMP,
                expected_start_at TIMESTAMP,
                expected_finish_at TIMESTAMP,
                contract_start_at TIMESTAMP,
                contract_duration INTEGER,
                average_crew_size INTEGER,
                estimating_hours DECIMAL,
                fee_percentage DECIMAL,
                profit_margin DECIMAL,
                final_value DECIMAL,
                follow_up_at TIMESTAMP,
                job_walk_at TIMESTAMP,
                rfis_due_at TIMESTAMP,
                project_size DECIMAL,
                is_nda_required BOOLEAN DEFAULT FALSE,
                project_is_public BOOLEAN DEFAULT TRUE,
                is_sealed_bidding BOOLEAN DEFAULT FALSE,
                request_type VARCHAR,
                source VARCHAR DEFAULT 'BuildingConnected',
                default_currency VARCHAR DEFAULT 'USD',
                owning_office_id INTEGER,
                is_archived BOOLEAN DEFAULT FALSE,
                bc_data JSONB
            )
        """)
        
        for project in projects.get('results', []):
            try:
                client = project.get('client', {}).get('company', {}) if isinstance(project.get('client'), dict) else {}
                location = project.get('location', {}) if isinstance(project.get('location'), dict) else {}
                
                cursor.execute("""
                    INSERT INTO projects (
                        project_id, name, client, location_state, submission_state, 
                        is_archived, bc_data, created_at, updated_at,
                        location, location_city, project_information, source
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (project_id) DO UPDATE SET
                        name = EXCLUDED.name,
                        client = EXCLUDED.client,
                        location_state = EXCLUDED.location_state,
                        submission_state = EXCLUDED.submission_state,
                        is_archived = EXCLUDED.is_archived,
                        bc_data = EXCLUDED.bc_data,
                        updated_at = EXCLUDED.updated_at,
                        location = EXCLUDED.location,
                        location_city = EXCLUDED.location_city,
                        project_information = EXCLUDED.project_information
                """, (
                    project.get("id", ""),
                    project.get("name", ""),
                    client.get("name", ""),
                    location.get("state", ""),
                    project.get("submissionState", "UNDECIDED"),
                    False,
                    json.dumps(project),
                    datetime.fromisoformat(project.get("createdAt", datetime.now().isoformat().replace('Z', '+00:00'))) if project.get("createdAt") else datetime.now(),
                    datetime.fromisoformat(project.get("updatedAt", datetime.now().isoformat().replace('Z', '+00:00'))) if project.get("updatedAt") else datetime.now(),
                    f"{location.get('city', '')}, {location.get('state', '')}".strip(', '),
                    location.get('city', ''),
                    project.get('description', ''),
                    'BuildingConnected'
                ))
            except Exception as e:
                logging.error("Failed to save project %s to PostgreSQL: %s", project.get("id", "unknown"), str(e), exc_info=True)
                continue
        
        conn.commit()
        cursor.close()
        conn.close()
        logging.info("Saved %d projects to PostgreSQL", len(projects.get('results', [])))
    except Exception as e:
        logging.error("Failed to save to PostgreSQL: %s", str(e), exc_info=True)
        raise

def apply_auto_filter(access_token):
    try:
        # Load filter settings from database
        filter_settings = load_filter_settings()
        auto_accept_gcs = filter_settings["auto_accept_gcs"]
        auto_decline_gcs = filter_settings["auto_decline_gcs"]
        no_work_states = filter_settings["no_work_states"]
        
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        cursor.execute("SELECT project_id, client, location_state FROM projects WHERE submission_state = 'UNDECIDED' AND is_archived = FALSE")
        projects = cursor.fetchall()
        
        headers = {'Authorization': f'Bearer {access_token}', 'Content-Type': 'application/json'}
        
        for project_id, gc, state in projects:
            try:
                submission_state = None
                is_archived = False
                
                if gc in auto_accept_gcs:
                    submission_state = "WILL_SUBMIT"
                elif gc in auto_decline_gcs or state in no_work_states:
                    submission_state = "DECLINED"
                    is_archived = True
                
                if submission_state:
                    payload = {
                        "submissionState": submission_state.lower().replace('_', ''),
                        "isArchived": is_archived
                    }
                    for attempt in range(3):
                        try:
                            response = requests.patch(f"{BC_API_URL}opportunities/{project_id}", headers=headers, json=payload)
                            if response.status_code == 429:
                                retry_after = int(response.headers.get('Retry-After', 60)) or 60
                                logging.warning(f"Rate limit hit for project %s, waiting %d seconds", project_id, retry_after)
                                time.sleep(retry_after)
                                continue
                            response.raise_for_status()
                            break
                        except requests.RequestException as e:
                            logging.error("API patch failed for project %s: %s", project_id, str(e), exc_info=True)
                            if attempt == 2:
                                raise
                    else:
                        logging.error("Failed to update project %s after retries", project_id, exc_info=True)
                        continue
                    
                    cursor.execute("""
                        UPDATE projects
                        SET submission_state = %s, is_archived = %s, updated_at = %s
                        WHERE project_id = %s
                    """, (submission_state, is_archived, datetime.now(), project_id))
            except Exception as e:
                logging.error("Failed to process project %s in auto-filter: %s", project_id, str(e), exc_info=True)
                continue
        
        conn.commit()
        cursor.close()
        conn.close()
        logging.info("Applied auto-filter to %d projects", len(projects))
    except Exception as e:
        logging.error("Error in apply_auto_filter: %s", str(e), exc_info=True)
        raise

def manual_project_decision(access_token, project_id, decision):
    try:
        headers = {'Authorization': f'Bearer {access_token}', 'Content-Type': 'application/json'}
        submission_state = "WILL_SUBMIT" if decision == "accept" else "DECLINED"
        is_archived = decision == "decline"
        
        payload = {
            "submissionState": submission_state.lower().replace('_', ''),
            "isArchived": is_archived
        }
        for attempt in range(3):
            try:
                response = requests.patch(f"{BC_API_URL}opportunities/{project_id}", headers=headers, json=payload)
                if response.status_code == 429:
                    retry_after = int(response.headers.get('Retry-After', 60)) or 60
                    logging.warning(f"Rate limit hit for project %s, waiting %d seconds", project_id, retry_after)
                    time.sleep(retry_after)
                    continue
                response.raise_for_status()
                break
            except requests.RequestException as e:
                logging.error("API patch failed for project %s: %s", project_id, str(e), exc_info=True)
                if attempt == 2:
                    raise
        else:
            logging.error("Failed to update project %s after retries", project_id, exc_info=True)
            return
        
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        cursor.execute("""
            UPDATE projects
            SET submission_state = %s, is_archived = %s, updated_at = %s
            WHERE project_id = %s
        """, (submission_state, is_archived, datetime.now(), project_id))
        conn.commit()
        cursor.close()
        conn.close()
        logging.info("Manually updated project %s to %s", project_id, decision)
    except Exception as e:
        logging.error("Error in manual_project_decision for project %s: %s", project_id, str(e), exc_info=True)
        raise

def fetch_project_updates(access_token):
    try:
        conn = psycopg2.connect(**DB_CONFIG)
        cursor = conn.cursor()
        
        cursor.execute("SELECT project_id, updated_at FROM projects WHERE submission_state = 'WILL_SUBMIT' AND is_archived = FALSE")
        projects = cursor.fetchall()
        
        headers = {'Authorization': f'Bearer {access_token}', 'Content-Type': 'application/json'}
        
        for project_id, last_updated in projects:
            try:
                for attempt in range(3):
                    try:
                        response = requests.get(f"{BC_API_URL}opportunities/{project_id}", headers=headers, timeout=30)
                        if response.status_code == 429:
                            retry_after = int(response.headers.get('Retry-After', 60)) or 60
                            logging.warning(f"Rate limit hit for project %s, waiting %d seconds", project_id, retry_after)
                            time.sleep(retry_after)
                            continue
                        response.raise_for_status()
                        break
                    except requests.RequestException as e:
                        logging.error("API get failed for project %s: %s", project_id, str(e), exc_info=True)
                        if attempt == 2:
                            raise
                else:
                    logging.error("Failed to fetch updates for project %s after retries", project_id, exc_info=True)
                    continue
                
                project_data = response.json()
                new_updated_at = datetime.fromisoformat(project_data.get("updatedAt", datetime.now().isoformat().replace('Z', '+00:00'))) if project_data.get("updatedAt") else datetime.now()
                if new_updated_at > last_updated:
                    client = project_data.get('client', {}).get('company', {}) if isinstance(project_data.get('client'), dict) else {}
                    location = project_data.get('location', {}) if isinstance(project_data.get('location'), dict) else {}
                    cursor.execute("""
                        UPDATE projects
                        SET bc_data = %s, updated_at = %s,
                            name = %s, client = %s, location_state = %s
                        WHERE project_id = %s
                    """, (
                        json.dumps(project_data),
                        new_updated_at,
                        project_data.get("name", ""),
                        client.get("name", ""),
                        location.get("state", ""),
                        project_id
                    ))
            except Exception as e:
                logging.error("Failed to update project %s: %s", project_id, str(e), exc_info=True)
                continue
        
        conn.commit()
        cursor.close()
        conn.close()
        logging.info("Checked updates for %d accepted projects", len(projects))
    except Exception as e:
        logging.error("Error in fetch_project_updates: %s", str(e), exc_info=True)
        raise

def run_data_pull(access_token, output_base="undecided_opportunities", force_run=False):
    try:
        if not force_run and not is_within_time_window():
            message = f"Current time is {datetime.now().strftime('%H:%M')}. Script only runs automatically between 6 PM and 6 AM."
            logging.info(message)
            return {"status": "skipped", "message": message}
        
        last_search_time = get_last_search_time()
        data = fetch_undecided_projects(access_token, last_search_time)
        
        if data.get('results', []):
            save_to_postgres(data)
            save_last_search_time()
            apply_auto_filter(access_token)
            fetch_project_updates(access_token)
            json_file = save_to_json(data, output_base)
            logging.info("Completed data pull, saved to %s", json_file)
            return {"status": "success", "message": f"Completed data pull, saved to {json_file}"}
        else:
            logging.info("No new undecided opportunities found")
            return {"status": "success", "message": "No new undecided opportunities found"}
    except Exception as e:
        logging.error("Data pull failed: %s", str(e), exc_info=True)
        return {"status": "error", "message": f"Data pull failed: {str(e)}"}

def save_to_json(data, output_path):
    try:
        os.makedirs(JSON_DIR, exist_ok=True)
        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
        filename = os.path.join(JSON_DIR, f"{output_path}_{timestamp}.json")
        with open(filename, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=4, ensure_ascii=False)
        logging.info("Data saved to %s with %d opportunities", filename, len(data.get('results', [])))
        return filename
    except Exception as e:
        logging.error("Failed to save JSON to %s: %s", filename, str(e), exc_info=True)
        raise

@app.route('/')
def index():
    return render_template_string("""
        <!DOCTYPE html>
        <html>
        <head>
            <title>BuildingConnected Data Pull</title>
            <style>
                body { font-family: Arial, sans-serif; text-align: center; padding: 50px; background-color: #1C1C1C; color: #FFFFFF; }
                button { padding: 10px 20px; font-size: 16px; cursor: pointer; background-color: #B8860B; color: #1C1C1C; border: none; border-radius: 4px; }
                button:hover { background-color: #DAA520; }
                #message { margin-top: 20px; color: #B8860B; }
                #error { margin-top: 20px; color: #FF4040; }
            </style>
        </head>
        <body>
            <h1>BuildingConnected Data Pull</h1>
            <button onclick="triggerPull()">Trigger Data Pull</button>
            <div id="message"></div>
            <div id="error"></div>
            <script>
                async function triggerPull() {
                    document.getElementById('message').textContent = 'Initiating data pull...';
                    document.getElementById('error').textContent = '';
                    try {
                        const response = await fetch('/api/trigger-pull', { method: 'POST' });
                        const result = await response.json();
                        if (result.status === 'success') {
                            document.getElementById('message').textContent = result.message;
                        } else {
                            document.getElementById('error').textContent = result.message;
                        }
                    } catch (error) {
                        document.getElementById('error').textContent = 'Error triggering data pull: ' + error.message;
                    }
                }
            </script>
        </body>
        </html>
    """)

@app.route('/api/trigger-pull', methods=['POST'])
def trigger_pull():
    try:
        access_token = get_access_token()
        logging.info("Manual data pull triggered via web interface")
        result = run_data_pull(access_token, force_run=True)
        return jsonify(result)
    except Exception as e:
        logging.error("Manual data pull failed: %s", str(e), exc_info=True)
        return jsonify({"status": "error", "message": f"Manual data pull failed: {str(e)}"})

def main():
    parser = argparse.ArgumentParser(description="Sync undecided opportunities from BuildingConnected to USIS CRM")
    parser.add_argument('--output', default='undecided_opportunities', help="Base name for output files")
    parser.add_argument('--verbose', action='store_true', help="Print detailed sample project data")
    parser.add_argument('--web', action='store_true', help="Run Flask web server for manual triggers")
    args = parser.parse_args()
    
    try:
        if args.web:
            logging.info("Starting Flask web server on http://localhost:5000")
            app.run(host='0.0.0.0', port=5000, debug=False)
        else:
            access_token = get_access_token()
            result = run_data_pull(access_token, args.output, force_run=False)
            print(result["message"])
            if result["status"] == "error":
                raise Exception(result["message"])
    except Exception as e:
        logging.error("Script failed: %s", str(e), exc_info=True)
        print(f"Error: {str(e)}")
        raise

if __name__ == "__main__":
    main()
