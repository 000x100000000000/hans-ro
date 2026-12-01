"""Explicit administrative import; reads a private envelope from stdin."""
import json
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from standalone import connect,valid_doc
from psycopg.types.json import Jsonb

value=json.load(sys.stdin)
doc=valid_doc(value['doc'])
with connect() as con:
    existing=con.execute('SELECT id,doc FROM localro.accounts WHERE lower(name)=lower(%s) FOR UPDATE',(value['name'],)).fetchone()
    if existing:
        if existing['doc']!=doc:raise SystemExit('Refusing to overwrite an existing account')
        print('Existing import is unchanged')
    else:
        con.execute('INSERT INTO localro.accounts(name,password_hash,doc) VALUES(%s,%s,%s)',(value['name'],value['password_hash'],Jsonb(doc)))
        print('Imported one account; preserved all document keys')
