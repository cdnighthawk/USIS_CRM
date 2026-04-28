import requests

resp = requests.get('http://localhost:5000/api/projects?stage=estimates&limit=5000', timeout=60)
resp.raise_for_status()
rows = (resp.json() or {}).get('data', [])

bidding = [
    p for p in rows
    if not bool(p.get('is_archived'))
    and str(p.get('submission_state') or '').strip().upper() == 'WILL_SUBMIT'
    and str(p.get('outcome_state') or '').strip().upper() == 'ACCEPTED'
]

print('api_rows', len(rows))
print('bidding_after_filter', len(bidding))
print('sample', [(r.get('project_name'), r.get('submission_state'), r.get('outcome_state')) for r in bidding[:10]])
