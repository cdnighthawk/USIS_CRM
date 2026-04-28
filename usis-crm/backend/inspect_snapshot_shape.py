import sys, json
sys.path.insert(0, '.')
from utils.db import get_db_connection

conn=get_db_connection(); cur=conn.cursor()
cur.execute("SELECT opportunity_data FROM bc_opportunity_snapshots ORDER BY captured_at DESC LIMIT 1")
row=cur.fetchone()
obj=row[0] if row else None
if isinstance(obj,str):
    obj=json.loads(obj)
print(type(obj).__name__)
if isinstance(obj,dict):
    print('top_keys', list(obj.keys())[:30])
    for k in ['id','attributes','data','type','name','submissionState']:
        if k in obj:
            v=obj[k]
            print(k, type(v).__name__)
            if isinstance(v,dict):
                print('  subkeys', list(v.keys())[:20])
            elif isinstance(v,list):
                print('  len', len(v))
elif isinstance(obj,list):
    print('len', len(obj))
    if obj and isinstance(obj[0],dict):
        print('first_keys', list(obj[0].keys())[:30])

cur.close(); conn.close()
