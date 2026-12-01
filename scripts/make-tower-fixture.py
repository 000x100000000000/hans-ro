"""Clone a captured account into a separate, disposable QA account."""
import json,secrets,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from standalone import connect,password_hash
from psycopg.types.json import Jsonb
name='tq'+secrets.token_hex(5)
with connect() as con:
    row=con.execute("SELECT doc FROM localro.accounts WHERE name='mymy19931218'").fetchone()
    con.execute('INSERT INTO localro.accounts(name,password_hash,doc) VALUES(%s,%s,%s)',(name,password_hash('TowerQA1202!'),Jsonb(row['doc'])))
print(name)
