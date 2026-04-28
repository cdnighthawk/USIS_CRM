import psycopg2, psycopg2.extras, json

conn = psycopg2.connect(dbname='CRM', user='postgres', password='Cosette1!2', host='localhost', port=5432)
cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)

# Fix 1: trade column is varchar(100), truncate or widen it
# First widen the column to TEXT
print("Widening trade column to TEXT...")
cur.execute("ALTER TABLE projects ALTER COLUMN trade TYPE TEXT")
conn.commit()
print("Done.\n")

# Now retry the failed groups
failed_names = [
    'Big Bear Administration Facility',
    'Wheeler Hangar PN76898',
    'Pinefield EMS',
    'Barnes & Noble - Ontario Mills, CA',
]

for display_name in failed_names:
    cur.execute("""
        SELECT id, trade, trades, gc_contacts, client_name
        FROM projects
        WHERE LOWER(TRIM(project_name)) = LOWER(TRIM(%s))
          AND project_stage = 'estimates'
        ORDER BY id
    """, (display_name,))
    rows = cur.fetchall()
    
    if len(rows) < 2:
        print(f"  SKIP {display_name!r}: only {len(rows)} record(s) left (already merged?)")
        continue

    row_ids = [r['id'] for r in rows]
    primary_id = min(row_ids)
    secondary_ids = [i for i in row_ids if i != primary_id]

    # Aggregate trades
    seen_trade_keys = set()
    combined_trades = []
    for row in rows:
        for t in ([row['trade']] if row['trade'] else []) + (row['trades'] or []):
            t = str(t or '').strip()
            if t and t.lower() not in seen_trade_keys:
                seen_trade_keys.add(t.lower())
                combined_trades.append(t)

    # Aggregate gc_contacts
    seen_gc_keys = set()
    combined_gc = []
    for row in rows:
        contacts = row['gc_contacts'] or []
        if not isinstance(contacts, list):
            continue
        for c in contacts:
            if not isinstance(c, dict):
                continue
            key = f"{str(c.get('name','') or '').lower()}|{str(c.get('email','') or '').lower()}"
            if key not in seen_gc_keys:
                seen_gc_keys.add(key)
                combined_gc.append(c)

    try:
        # Reassign child rows (include leads table for Barnes & Noble case)
        for sec_id in secondary_ids:
            for tbl, col in [
                ('bc_project_changes', 'project_id'),
                ('estimates', 'project_id'),
                ('rfis', 'project_id'),
                ('submittals', 'project_id'),
                ('drawings', 'project_id'),
                ('leads', 'project_id'),
            ]:
                try:
                    cur.execute(f'UPDATE {tbl} SET {col} = %s WHERE {col} = %s', (primary_id, sec_id))
                except Exception as e:
                    pass  # table might not exist or column name differs

        primary_trade = ', '.join(combined_trades) if combined_trades else None
        cur.execute("""
            UPDATE projects
            SET trade = %s, trades = %s::jsonb, gc_contacts = %s::jsonb, updated_at = NOW()
            WHERE id = %s
        """, (primary_trade, json.dumps(combined_trades), json.dumps(combined_gc), primary_id))

        for sec_id in secondary_ids:
            cur.execute('DELETE FROM projects WHERE id = %s', (sec_id,))

        conn.commit()
        print(f"  ✓ {display_name!r} — merged {len(rows)} records into #{primary_id}, trades: {combined_trades}")

    except Exception as e:
        conn.rollback()
        print(f"  ✗ {display_name!r} — ERROR: {e}")

print("\nAll done.")
cur.close()
conn.close()
