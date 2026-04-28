import psycopg2

conn = psycopg2.connect(
    host='localhost',
    database='CRM',
    user='postgres',
    password='Cosette1!2'
)
cur = conn.cursor()
cur.execute("SELECT column_name, data_type FROM information_schema.columns WHERE table_name='projects' ORDER BY ordinal_position")
columns = cur.fetchall()
print("Projects table columns:")
for col in columns:
    print(f'  {col[0]}: {col[1]}')

# Also check a sample project
print("\nSample project:")
cur.execute("SELECT * FROM projects LIMIT 1")
sample = cur.fetchone()
if sample:
    desc = [col[0] for col in cur.description]
    for name, value in zip(desc, sample):
        print(f'  {name}: {value}')

cur.close()
conn.close()
