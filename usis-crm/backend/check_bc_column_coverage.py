import sys
import json
sys.path.insert(0, '.')
from utils.db import get_db_connection

conn = get_db_connection()
cur = conn.cursor()

cur.execute("SELECT COUNT(*) FROM projects WHERE source='building_connected'")
projects_count = cur.fetchone()[0]

cur.execute("SELECT COUNT(*) FROM bc_opportunity_snapshots")
snapshots_count = cur.fetchone()[0]

cur.execute("SELECT opportunity_data FROM bc_opportunity_snapshots ORDER BY captured_at DESC LIMIT 1")
row = cur.fetchone()
keys = []
if row and row[0]:
    payload = row[0]
    if isinstance(payload, str):
        payload = json.loads(payload)
    if isinstance(payload, dict):
        keys = sorted(payload.keys())

mapped_from_bc_keys = {
    'id','name','number','client','location','tradeName','type','marketSector',
    'finalValue','value','estimatedValue','dueDate','dueAt','submissionState',
    'priority','description','projectInformation','additionalInfo','isSealedBidding',
    'createdAt','updatedAt','isArchived','jobWalkAt','rfisDueAt','expectedStartAt',
    'expectedFinishAt','projectSize','bid','submittedAt'
}

present_mapped_keys = sorted(k for k in keys if k in mapped_from_bc_keys)
unmapped_keys = sorted(k for k in keys if k not in mapped_from_bc_keys)

print('bc_projects', projects_count)
print('snapshot_rows', snapshots_count)
print('latest_snapshot_top_level_keys_count', len(keys))
print('mapped_bc_keys_present_count', len(present_mapped_keys))
print('mapped_bc_keys_present', present_mapped_keys)
print('unmapped_keys_count', len(unmapped_keys))
print('unmapped_keys_sample', unmapped_keys[:30])

cur.close()
conn.close()
