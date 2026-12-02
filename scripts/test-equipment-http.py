"""Consume actual client-generated equipment projections in an isolated HTTP/DB service."""
import json
import os
from pathlib import Path
import secrets
import sys
import unittest
from urllib.error import HTTPError
from urllib.request import Request,urlopen

ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from standalone import connect,valid_doc
from psycopg.types.json import Jsonb

EXPECTED=dict(uids=[],bound=[],cards={},ores={},kafra=0)


class EquipmentHTTP(unittest.TestCase):
    def call(self,action,body=None,token=None,method=None):
        headers={'Content-Type':'application/json'}
        if token:headers['x-session']=token
        req=Request('http://127.0.0.1:8786/api/'+action,data=None if body is None else json.dumps(body).encode(),headers=headers,method=method)
        try:
            with urlopen(req,timeout=30) as r:return r.status,json.load(r)
        except HTTPError as e:return e.code,json.load(e)

    def test_all_class_gender_slot_save_and_reconnect(self):
        self.assertEqual(os.environ.get('COFFEE_ISOLATED_TEST'),'1','Requires a dedicated QA database')
        fixtures=json.loads((ROOT/'var/equipment-fixtures.json').read_text('utf8'))
        self.assertGreaterEqual(len(fixtures),460)
        name='equipqa'+secrets.token_hex(4);password='EquipmentQA-'+secrets.token_hex(8)
        status,login=self.call('register',dict(name=name,password=password,doc={}))
        self.assertEqual(status,200,login);self.assertEqual(login['trade'],EXPECTED)
        token=login['token'];aid=login['id']
        for index,case in enumerate(fixtures):
            with self.subTest(job=case['job'],gender=case['gender'],slot=case['slot']):
                with connect() as con:
                    con.execute('UPDATE localro.accounts SET doc=%s,rev=rev+1 WHERE id=%s',(Jsonb(valid_doc(case['before'])),aid))
                status,state=self.call('save',token=token);self.assertEqual(status,200,state);self.assertEqual(state['trade'],EXPECTED)
                for label in ('unequipped','after'):
                    body=dict(doc=case[label],rev=state['rev'],wid='equip-'+secrets.token_hex(12))
                    status,state=self.call('save',body,token,'PUT');self.assertEqual(status,200,state);self.assertEqual(state['trade'],EXPECTED)
                    self.assertEqual(self.call('save',body,token,'PUT'),(status,state))
                    self.assertEqual(self.call('save',body|{'rev':-1},token,'PUT')[0],409)
                status,restored=self.call('save',token=token);self.assertEqual(status,200,restored);self.assertEqual(restored['doc'],case['after'])
            if (index+1)%50==0:print('Completed equipment HTTP cases:',index+1,flush=True)
        print('PASS complete class/gender/slot HTTP cases:',len(fixtures),flush=True)
        self.assertEqual(self.call('logout',{},token)[0],200)
        self.assertEqual(self.call('save',token=token)[0],401)
        status,relogin=self.call('login',dict(name=name,password=password));self.assertEqual(status,200,relogin)
        self.assertEqual(relogin['doc'],case['after']);self.assertEqual(relogin['trade'],EXPECTED);token=relogin['token']
        # Previously committed receipts may contain the old malformed projection.
        with connect() as con:
            con.execute("UPDATE localro.writes SET reply=jsonb_set(reply,'{trade}','{}'::jsonb) WHERE account=%s AND wid=%s",(aid,body['wid']))
        status,replay=self.call('save',body,token,'PUT');self.assertEqual(status,200,replay);self.assertEqual(replay['trade'],EXPECTED)
        self.assertEqual(self.call('save')[0],401)


if __name__=='__main__':unittest.main(verbosity=2,failfast=True)
