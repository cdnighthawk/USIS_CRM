import psycopg2, psycopg2.extras, json

conn = psycopg2.connect(dbname='CRM', user='postgres', password='Cosette1!2', host='localhost', port=5432)
cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)

# Find all estimates-stage duplicates by project name
cur.execute("""
    SELECT
        LOWER(TRIM(project_name)) AS norm_name,
        TRIM(project_name) AS display_name,
        COUNT(*) AS cnt,
        ARRAY_AGG(id ORDER BY id) AS ids,
        ARRAY_REMOVE(ARRAY_AGG(DISTINCT NULLIF(TRIM(trade), '')), NULL) AS trades
    FROM projects
    WHERE project_stage = 'estimates'
      AND project_name IS NOT NULL
      AND TRIM(project_name) != ''
    GROUP BY LOWER(TRIM(project_name)), TRIM(project_name)
    HAVING COUNT(*) > 1
    ORDER BY cnt DESC, TRIM(project_name)
""")
groups = cur.fetchall()
print(f"Found {len(groups)} estimates-stage duplicate groups to merge:\n")
for g in groups:
    print(f"  {g['display_name']!r}: {g['cnt']} records {g['ids']} trades={g['trades']}")

if not groups:
    print("Nothing to combine.")
    conn.close()
    exit(0)

print(f"\nMerging {len(groups)} groups...\n")

merged = 0
errors = 0

for g in groups:
    row_ids = list(g['ids'])
    primary_id = min(row_ids)
    secondary_ids = [i for i in row_ids if i != primary_id]

    try:
        # Fetch all rows for this group
        cur.execute("""
            SELECT id, trade, trades, gc_contacts, client_name
            FROM projects WHERE id = ANY(%s)
        """, (row_ids,))
        rows = cur.fetchall()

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

        # Reassign child rows
        for sec_id in secondary_ids:
            for tbl, col in [('bc_project_changes','project_id'), ('estimates','project_id'),
                              ('rfis','project_id'), ('submittals','project_id'), ('drawings','project_id')]:
                try:
                    cur.execute(f'UPDATE {tbl} SET {col} = %s WHERE {col} = %s', (primary_id, sec_id))
                except Exception:
                    pass

        # Update primary
        primary_trade = ', '.join(combined_trades) if combined_trades else None
        cur.execute("""
            UPDATE projects
            SET trade = %s, trades = %s::jsonb, gc_contacts = %s::jsonb, updated_at = NOW()
            WHERE id = %s
        """, (primary_trade, json.dumps(combined_trades), json.dumps(combined_gc), primary_id))

        # Delete secondaries
        for sec_id in secondary_ids:
            cur.execute('DELETE FROM projects WHERE id = %s', (sec_id,))

        conn.commit()
        print(f"  ✓ {g['display_name']!r} — merged {g['cnt']} records into #{primary_id}, trades: {combined_trades}")
        merged += 1

    except Exception as e:
        conn.rollback()
        print(f"  ✗ {g['display_name']!r} — ERROR: {e}")
        errors += 1

print(f"\nDone. Merged: {merged}, Errors: {errors}")
cur.close()
conn.close()
