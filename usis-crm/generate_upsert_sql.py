import json

# Load your JSON file - using the correct full path
with open(r'D:\CRM-New\usis-crm\bc_opportunities_time_filtered_20250812_235006.json', 'r', encoding='utf-8') as f:
    data = json.load(f)

opportunities = data['data']  # list of 74 items

print("-- SQL upsert for all 74 opportunities")
print("-- Paste this entire block into pgAdmin Query Tool and execute")
print("")

for opp in opportunities:
    attrs = opp['attributes']
    
    external_id = attrs['id']
    name = attrs['name'].replace("'", "''")  # escape single quotes for SQL
    
    # Safe location handling
    location = attrs.get('location') or {}
    site_address = location.get('complete', 'Unknown/No Address').replace("'", "''")
    
    description = (attrs.get('projectInformation') or '').replace("'", "''")
    trade_specialty = (attrs.get('tradeName') or '').replace("'", "''")
    client_name = attrs['client']['company']['name'].replace("'", "''")
    
    # Dates - convert ISO to DATE (strip time part)
    start_date = attrs.get('expectedStartAt')
    if start_date:
        start_date = start_date[:10]  # '2025-10-06'
    
    end_date = attrs.get('expectedFinishAt')
    if end_date:
        end_date = end_date[:10]
    
    bid_due_date = attrs.get('dueAt')
    if bid_due_date:
        bid_due_date = bid_due_date[:10]
    
    area = attrs.get('projectSize')
    
    print(f"""INSERT INTO core.projects (
    external_id, name, site_address, start_date, end_date, estimated_area_sqft,
    trade_specialty, description, bid_due_date, client_name, status, last_synced_at
) VALUES (
    '{external_id}',
    '{name}',
    '{site_address}',
    {f"'{start_date}'::DATE" if start_date else 'NULL'},
    {f"'{end_date}'::DATE" if end_date else 'NULL'},
    {area if area is not None else 'NULL'},
    '{trade_specialty}',
    '{description}',
    {f"'{bid_due_date}'::DATE" if bid_due_date else 'NULL'},
    '{client_name}',
    'bid_invited',
    CURRENT_TIMESTAMP
)
ON CONFLICT (external_id) DO UPDATE SET
    name = EXCLUDED.name,
    site_address = EXCLUDED.site_address,
    start_date = EXCLUDED.start_date,
    end_date = EXCLUDED.end_date,
    estimated_area_sqft = EXCLUDED.estimated_area_sqft,
    trade_specialty = EXCLUDED.trade_specialty,
    description = EXCLUDED.description,
    bid_due_date = EXCLUDED.bid_due_date,
    client_name = EXCLUDED.client_name,
    status = EXCLUDED.status,
    last_synced_at = EXCLUDED.last_synced_at;
""")

print("\n-- End of upsert statements")
print(f"-- Total statements generated: {len(opportunities)}")