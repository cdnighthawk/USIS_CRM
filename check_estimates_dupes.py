import psycopg2, json, os, sys

conn = psycopg2.connect(dbname='CRM', user='postgres', password='Cosette1!2', host='localhost', port=5432)

cur = conn.cursor()

# Check what stage the estimates-stage projects have
cur.execute("""
SELECT project_stage, COUNT(*) 
FROM projects 
GROUP BY project_stage 
ORDER BY count DESC
""")
print("Project stages:")
for row in cur.fetchall():
    print(f"  {row[0]}: {row[1]}")

print()

# Look for Wheeler Hanger specifically
cur.execute("""
SELECT id, project_name, project_stage, trade, client_name
FROM projects
WHERE project_name ILIKE '%wheeler%' OR project_name ILIKE '%hanger%'
ORDER BY project_name, id
""")
rows = cur.fetchall()
print(f"Wheeler/Hanger projects ({len(rows)}):")
for r in rows:
    print(f"  id={r[0]}, name={r[1]!r}, stage={r[2]}, trade={r[3]}, client={r[4]}")

print()

# Show all duplicate project names in ANY stage
cur.execute("""
SELECT LOWER(TRIM(project_name)) AS norm_name, COUNT(*), ARRAY_AGG(id), ARRAY_AGG(project_stage)
FROM projects
WHERE project_name IS NOT NULL AND TRIM(project_name) != ''
GROUP BY LOWER(TRIM(project_name))
HAVING COUNT(*) > 1
ORDER BY count DESC
LIMIT 20
""")
print("Duplicate project names (any stage):")
for r in cur.fetchall():
    print(f"  {r[0]!r}: {r[1]} records, ids={r[2]}, stages={r[3]}")

cur.close()
conn.close()
