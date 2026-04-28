"""
Import Procore sandbox project into CRM database so it appears in the UI.
Also imports any synced submittals/RFIs from the Procore sync downloads.
"""
import json
import os
import psycopg2
from pathlib import Path

DB = dict(host='localhost', port=5432, dbname='CRM', user='postgres', password='Cosette1!2')
SYNC_STATE = Path(__file__).parent / 'procore-sync' / 'sync_state' / 'procore_sync_state.json'
DOWNLOADS  = Path(__file__).parent / 'procore-sync' / 'downloads' / 'procore'

PROCORE_PROJECT_ID = 325722
PROCORE_PROJECT_NAME = 'Sandbox Test Project'

conn = psycopg2.connect(**DB)
cur  = conn.cursor()

# ── 1. Upsert the project ────────────────────────────────────────────────────
cur.execute("SELECT id FROM projects WHERE external_id = %s LIMIT 1", (str(PROCORE_PROJECT_ID),))
row = cur.fetchone()

if row:
    crm_project_id = row[0]
    print(f"Project already exists: CRM id={crm_project_id}")
else:
    cur.execute("""
        INSERT INTO projects (
            project_name, status, source, external_id,
            project_stage, created_at, updated_at
        ) VALUES (
            %s, 'active', 'procore', %s,
            'construction', NOW(), NOW()
        ) RETURNING id
    """, (PROCORE_PROJECT_NAME, str(PROCORE_PROJECT_ID)))
    crm_project_id = cur.fetchone()[0]
    conn.commit()
    print(f"Inserted Procore sandbox project → CRM id={crm_project_id}")

# ── 2. Import submittals (if any JSON download exists) ───────────────────────
submittal_dir = DOWNLOADS / str(PROCORE_PROJECT_ID) / 'submittals'
imported_submittals = 0
if submittal_dir.exists():
    for f in submittal_dir.glob('*.json'):
        try:
            data = json.loads(f.read_text())
            items = data if isinstance(data, list) else data.get('data', [data])
            for item in items:
                cur.execute("""
                    INSERT INTO submittals (
                        project_id, submittal_number, title, status,
                        spec_section, submittal_type, created_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, NOW())
                    ON CONFLICT DO NOTHING
                """, (
                    crm_project_id,
                    str(item.get('number', item.get('id', ''))),
                    item.get('title', item.get('name', 'Untitled')),
                    item.get('status', 'open'),
                    item.get('spec_section', ''),
                    item.get('submittal_type', 'product_data'),
                ))
                imported_submittals += 1
        except Exception as e:
            print(f"  Skipping {f.name}: {e}")
    conn.commit()
print(f"Submittals imported: {imported_submittals}")

# ── 3. Import RFIs (if any JSON download exists) ─────────────────────────────
rfi_dir = DOWNLOADS / str(PROCORE_PROJECT_ID) / 'rfis'
imported_rfis = 0
if rfi_dir.exists():
    for f in rfi_dir.glob('*.json'):
        try:
            data = json.loads(f.read_text())
            items = data if isinstance(data, list) else data.get('data', [data])
            for item in items:
                cur.execute("""
                    INSERT INTO rfis (
                        project_id, rfi_number, subject, status,
                        question, created_at
                    ) VALUES (%s, %s, %s, %s, %s, NOW())
                    ON CONFLICT DO NOTHING
                """, (
                    crm_project_id,
                    str(item.get('number', item.get('id', ''))),
                    item.get('subject', item.get('title', 'Untitled')),
                    item.get('status', 'open'),
                    item.get('question', ''),
                ))
                imported_rfis += 1
        except Exception as e:
            print(f"  Skipping {f.name}: {e}")
    conn.commit()
print(f"RFIs imported: {imported_rfis}")

# ── 4. Ensure drawings table has the project_id entry header ─────────────────
cur.execute("SELECT COUNT(*) FROM drawings WHERE project_id = %s", (crm_project_id,))
drawing_count = cur.fetchone()[0]
print(f"Drawings already in DB for this project: {drawing_count}")

conn.close()
print(f"\nDone. Open http://localhost:3000/projects/{crm_project_id} to view.")
print(f"      http://localhost:3000/projects/{crm_project_id}/drawings for drawings.")
