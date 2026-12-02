"""Verify migrated imported data without printing private character contents."""
import json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from standalone import connect,LOCAL_VERSION
source=json.load(sys.stdin);original=source.get('doc',source)
with connect() as con:
    a=con.execute('SELECT id,doc FROM localro.accounts WHERE name=%s',(sys.argv[1],)).fetchone()
    assert a,'missing account'
    backup=con.execute('SELECT before_doc FROM localro.migrations WHERE account=%s AND version=%s',(a['id'],LOCAL_VERSION)).fetchone()
    assert backup and backup['before_doc']==original,'migration snapshot differs from official capture'
    actual=a['doc'];before=json.loads(original['characters.v1']);after={c['id']:c for c in json.loads(actual['characters.v1'])}
    assert len(before)==len(after)==8
    for old in before:
        new=after[old['id']]
        assert new['job']==old['promotion'] and new['jobLevel']==1 and new['jobExp']==0
        assert new['localSecondJob']=={'version':1,'base':old['job'],'baseJobLevel':old['jobLevel'],'baseJobExp':old.get('jobExp',0)}
        assert 'promotion' not in new
        assert {k:v for k,v in old.items() if k not in ('job','promotion','jobLevel','jobExp')}=={k:v for k,v in new.items() if k not in ('job','jobLevel','jobExp','localSecondJob')}
    assert {k:json.loads(v) for k,v in original.items() if k!='characters.v1'}=={k:json.loads(v) for k,v in actual.items() if k!='characters.v1'}
print('PASS 8 imported second jobs; inherited character fields and 13 other documents preserved; pre-migration snapshot matches official capture')
