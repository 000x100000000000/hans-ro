"""Compare imported data without exposing any save contents."""
import hashlib
import json
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from standalone import connect

snapshot=json.load(sys.stdin)
with connect() as con:
    row=con.execute('SELECT doc FROM localro.accounts WHERE name=%s',(snapshot['name'],)).fetchone()
assert row is not None
expected=snapshot['doc'];actual=row['doc']
assert set(expected)==set(actual),'Document keys differ'
for key in expected:assert json.loads(expected[key])==json.loads(actual[key]),'Document differs: '+key
print(json.dumps({'result':'PASS','keys':len(expected),'characters':len(json.loads(actual['characters.v1'])),'sha256':hashlib.sha256(json.dumps(expected,sort_keys=True).encode()).hexdigest()}))
