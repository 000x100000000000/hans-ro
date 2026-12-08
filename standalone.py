"""Loopback deployment backend for the preserved RO Survivors browser client."""
import asyncio
from collections import defaultdict, deque
import hashlib
import hmac
import json
import math
import os
from pathlib import Path
import re
import secrets
import subprocess
import time

from aiohttp import web, WSMsgType
import psycopg
import tower
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

ROOT=Path(__file__).resolve().parent
DSN=os.environ['DATABASE_URL']
BUILD='9742f92f6'
LOCAL_VERSION='second-jobs-1'
limits=defaultdict(deque)
RULES=json.loads((ROOT/'client/rules.json').read_text('utf8'))

def native(doc,body,run=None):
    result=subprocess.run(['node',str(ROOT/'scripts/native-ledger.mjs')],input=json.dumps({'doc':doc,'body':body,'run':run},default=str),capture_output=True,text=True,encoding='utf8',timeout=20)
    if result.returncode:
        code=result.stderr if result.stderr in ('bad','missing','unsupported') else 'native'
        if body.get('op') in ('storyOffers','storyValidate'):
            stage=body.get('stage');stage=stage if isinstance(stage,str) and stage in RULES['stages'] else 'invalid'
            print(f'story_rejected version=1 phase={body["op"]} stage={stage} code={code}',flush=True)
        field={'storyValidate':'story.settlement','secondJobsValidate':'character.rules'}.get(body.get('op'))
        raise Reject(code,501 if code=='unsupported' else 400,**({'field':field} if field else {}))
    reply=json.loads(result.stdout)
    if body.get('op')=='secondJobsValidate' and (not isinstance(reply,dict) or type(reply.get('starterGrantsVersion')) is not int or reply['starterGrantsVersion']!=1):
        raise Reject('nativeVersion',503)
    if body.get('op')=='storyValidate' and (not isinstance(reply,dict) or type(reply.get('storyGrantsVersion')) is not int or reply['storyGrantsVersion']!=1):
        raise Reject('nativeVersion',503)
    return reply

def connect(): return psycopg.connect(DSN,row_factory=dict_row)
def password_hash(password,salt=None):
    salt=salt or secrets.token_hex(16)
    return salt+':'+hashlib.scrypt(password.encode(),salt=bytes.fromhex(salt),n=16384,r=8,p=1).hex()

def answers_hash(answers,salt=None):
    salt=salt or secrets.token_hex(16)
    payload='\0'.join(str(a).casefold().strip() for a in answers)
    return salt+':'+hashlib.scrypt(payload.encode(),salt=bytes.fromhex(salt),n=16384,r=8,p=1).hex()

def valid_answers(value):
    if not isinstance(value,list) or len(value)!=5: raise Reject('bad')
    if any(not isinstance(a,str) or not 1<=len(a)<=80 for a in value): raise Reject('bad')
    return value

def store_answers(con,account_id,answers):
    hashed=answers_hash(answers)
    con.execute('INSERT INTO localro.services VALUES(%s,%s,%s) ON CONFLICT(account,key) DO UPDATE SET value=EXCLUDED.value',
                (account_id,'security-questions',Jsonb({'hash':hashed})))
    return con.execute("UPDATE localro.accounts SET recovery='set' WHERE id=%s RETURNING *",(account_id,)).fetchone()

def clear_answers(con,account_id):
    con.execute("DELETE FROM localro.services WHERE account=%s AND key='security-questions'",(account_id,))
    return con.execute("UPDATE localro.accounts SET recovery='declined' WHERE id=%s RETURNING *",(account_id,)).fetchone()

def verify_answers(con,account,answers):
    row=con.execute("SELECT value FROM localro.services WHERE account=%s AND key='security-questions'",(account['id'],)).fetchone()
    if not row or account.get('recovery')!='set': raise Reject('missing',404)
    saved=row['value'].get('hash','')
    if not isinstance(saved,str) or ':' not in saved: raise Reject('missing',404)
    salt=saved.split(':',1)[0]
    return hmac.compare_digest(saved,answers_hash(answers,salt))

def recover_attempts(con,account_id,failed=False):
    key='recover-attempts'
    row=con.execute('SELECT value FROM localro.services WHERE account=%s AND key=%s',(account_id,key)).fetchone()
    value=row['value'] if row else {'count':0,'at':0}
    now=time.time()
    if now-float(value.get('at',0))>7*24*3600: value={'count':0,'at':now}
    if failed:
        value={'count':int(value.get('count',0))+1,'at':now}
        con.execute('INSERT INTO localro.services VALUES(%s,%s,%s) ON CONFLICT(account,key) DO UPDATE SET value=EXCLUDED.value',
                    (account_id,key,Jsonb(value)))
    return int(value.get('count',0))

class Reject(Exception):
    def __init__(self,code,status=400,**extra): self.body={'error':code,**extra}; self.status=status

def bounded(value,depth=0):
    if depth>32: raise Reject('bad')
    if isinstance(value,dict):
        if len(value)>10000: raise Reject('bad')
        for k,v in value.items():
            if not isinstance(k,str) or len(k)>200: raise Reject('bad')
            bounded(v,depth+1)
    elif isinstance(value,list):
        if len(value)>20000: raise Reject('bad')
        for v in value: bounded(v,depth+1)
    elif isinstance(value,str):
        if len(value)>4000000: raise Reject('bad')
    elif isinstance(value,(int,float)) and (not math.isfinite(value) or abs(value)>1e15): raise Reject('bad')
    elif value is not None and not isinstance(value,(bool,int,float)): raise Reject('bad')

def valid_doc(doc):
    if not isinstance(doc,dict) or len(doc)>300: raise Reject('bad')
    for k,v in doc.items():
        if not re.fullmatch(r'[\w.-]{1,160}',k) or not isinstance(v,str): raise Reject('bad')
        try: parsed=json.loads(v)
        except ValueError: raise Reject('bad')
        bounded(parsed)
        if k=='characters.v1':
            if not isinstance(parsed,list) or len(parsed)>15: raise Reject('bad')
            ids=[c.get('id') for c in parsed if isinstance(c,dict)]
            if len(ids)!=len(parsed) or len(set(ids))!=len(ids): raise Reject('bad')
    return doc

def client_reply(value):
    # The equipment UI reads uids even when no trading is available locally.
    return value|{'px':1,'trade':{'uids':[],'bound':[],'cards':{},'ores':{},'kafra':0}}

def save_reply(account):
    return client_reply({k:account[k] for k in ('id','name','rev','doc','recovery')})|{'pending':[]}

def validate_projection(old_doc,new_doc,story_items=(),drop=None,wipe=False):
    old=json.loads(old_doc.get('account.v1','{}'));new=json.loads(new_doc.get('account.v1','{}'))
    if drop is None:drop=[]
    if not isinstance(drop,list) or len(drop)>100 or any(not isinstance(uid,str) or len(uid)>80 for uid in drop):raise Reject('bad')
    if type(wipe) is not bool:raise Reject('bad')
    old_chars={c['id']:c for c in json.loads(old_doc.get('characters.v1','[]'))}
    chars={c['id']:c for c in json.loads(new_doc.get('characters.v1','[]'))}
    deleted=set(old_chars)-set(chars)
    if wipe:
        if chars or new.get('inventory') or new.get('cards') or json.loads(new_doc.get('pets.v1','{}')).get('pets'):raise Reject('authority',403)
        old={}
    for field,default in [('kafra',0),('materials',{}),('jewels',{}),('dust',0),('unlocks',[])]:
        if old.get(field,default)!=new.get(field,default):raise Reject('authority',403)
    before={x['uid']:x for x in old.get('inventory',[])}
    after={x['uid']:x for x in new.get('inventory',[])}
    removed=set(before)-set(after)
    if len(after)!=len(new.get('inventory',[])):raise Reject('authority',403)
    for uid in removed:
        if uid not in drop and before[uid].get('owner') not in deleted:raise Reject('authority',403)
        if any(uid in c.get('equipped',{}).values() for c in chars.values()):raise Reject('authority',403)
    existing=set(old_chars)
    story_grants={item['uid']:item for item in story_items}
    for uid,item in after.items():
        if uid in before:
            for field in ('itemId','quality','affixes','ilvl','tier','refine','owner'):
                if item.get(field)!=before[uid].get(field):raise Reject('authority',403)
        else:
            if uid in story_grants:
                if item!=story_grants[uid]:raise Reject('authority',403)
                continue
            definition=RULES['items'].get(str(item.get('itemId')),{})
            owner=item.get('owner')
            # The shipped character creator may supply a starter without an owner field.
            candidates=[c for cid,c in chars.items() if cid not in existing and (not definition.get('jobs') or c['job'] in definition['jobs'])]
            if not definition.get('starter') or not candidates or owner is not None and not any(c['id']==owner for c in candidates):raise Reject('authority',403)
            if item.get('quality',0)!=0 or item.get('affixes',[]):raise Reject('authority',403)
    def total_cards(account):
        counts={}
        for key,count in account.get('cards',{}).items():
            if type(count) is not int or count<0:raise Reject('authority',403)
            counts[str(key)]=count
        for item in account.get('inventory',[]):
            for card in item.get('cards',[]):
                if card:counts[str(card)]=counts.get(str(card),0)+1
        return {k:v for k,v in counts.items() if v}
    # Character deletion destroys its bound starter gear; explicit discards
    # return socketed cards through the original K5/Ku builder.
    retained=old|{'inventory':[item for item in old.get('inventory',[]) if item['uid'] not in removed or item.get('owner') not in deleted or item['uid'] in drop]}
    if total_cards(retained)!=total_cards(new):raise Reject('authority',403)

def authenticate(con,token):
    digest=hashlib.sha256(token.encode()).hexdigest()
    row=con.execute('SELECT a.* FROM localro.accounts a JOIN localro.sessions s ON s.account=a.id WHERE s.token=%s AND s.expires>now() FOR UPDATE OF a',(digest,)).fetchone()
    if not row: raise Reject('session',401)
    return upgrade_projection(con,upgrade_second_jobs(con,row))

def upgrade_projection(con,a):
    version='projection-normalize-1'
    if not json.loads(a['doc'].get('characters.v1','[]')):return a
    if con.execute('SELECT 1 FROM localro.services WHERE account=%s AND key=%s',(a['id'],version)).fetchone():return a
    result=native(a['doc'],{'op':'projectionNormalize'})
    if type(result.get('projectionVersion')) is not int or result['projectionVersion']!=1:raise Reject('nativeVersion',503)
    if result['doc']!=a['doc']:
        con.execute('INSERT INTO localro.migrations(account,version,before_doc) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING',(a['id'],version,Jsonb(a['doc'])))
        a=con.execute('UPDATE localro.accounts SET doc=%s,rev=rev+1 WHERE id=%s RETURNING *',(Jsonb(result['doc']),a['id'])).fetchone()
    con.execute('INSERT INTO localro.services VALUES(%s,%s,%s)',(a['id'],version,Jsonb({'version':1})))
    return a

def upgrade_second_jobs(con,a):
    chars=json.loads(a['doc'].get('characters.v1','[]'))
    if not any(c.get('promotion') and c.get('jobLevel',0)>=50 for c in chars):return a
    result=native(a['doc'],{'op':'secondJobsMigrate'})
    if not result['changed']:return a
    con.execute('INSERT INTO localro.migrations(account,version,before_doc) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING',(a['id'],LOCAL_VERSION,Jsonb(a['doc'])))
    return con.execute('UPDATE localro.accounts SET doc=%s,rev=rev+1 WHERE id=%s RETURNING *',(Jsonb(result['doc']),a['id'])).fetchone()


def story_offer(con,account,run,legacy=False):
    key='story-offer:'+run['id']
    row=con.execute('SELECT value FROM localro.services WHERE account=%s AND key=%s',(account['id'],key)).fetchone()
    if row:return row['value']
    value=native(account['doc'],{'op':'storyOffers','stage':run['stage'],'char':run['character_id'],'skip':run['request'].get('skip') is True})
    if type(value.get('version')) is not int or value['version']!=1:raise Reject('nativeVersion',503)
    if legacy:value=value|{'legacy':True}
    claimed=con.execute('SELECT 1 FROM localro.services WHERE account=%s AND key=%s',
                        (account['id'],'story-claimed:'+run['character_id']+':'+run['stage'])).fetchone()
    if claimed:value=value|{'offers':[]}
    con.execute('INSERT INTO localro.services VALUES(%s,%s,%s)',(account['id'],key,Jsonb(value)))
    return value


def run_reply(con,account,run):
    result={'run':run['id'],'cap':run_cap(run['stage'],run['request']),'inc':0}
    if RULES['stages'][run['stage']].get('story'):
        offered=story_offer(con,account,run)
        result|={'storyOffersVersion':offered['version'],'storyOffers':offered['offers']}
    return result

def dispatch(method,action,b,token):
    with connect() as con:
        if action=='health': return {'ok':True,'build':BUILD,'localVersion':LOCAL_VERSION,'database':'PostgreSQL','version':con.execute('SHOW server_version').fetchone()['server_version']}
        if action in ('register','login'):
            name=b.get('name','');password=b.get('password','')
            if not isinstance(name,str) or not re.fullmatch(r'\w{3,16}',name) or not isinstance(password,str) or not 8<=len(password)<=128: raise Reject('bad')
            if action=='register':
                doc=valid_doc(b.get('doc',{}))
                answers=valid_answers(b['answers']) if 'answers' in b else None
                recovery='set' if answers else 'declined'
                try: a=con.execute('INSERT INTO localro.accounts(name,password_hash,doc,recovery) VALUES(%s,%s,%s,%s) RETURNING *',(name,password_hash(password),Jsonb(doc),recovery)).fetchone()
                except psycopg.errors.UniqueViolation: raise Reject('nameTaken',409)
                if answers: a=store_answers(con,a['id'],answers)
                guest=b.get('guest')
                if isinstance(guest,str) and re.fullmatch(r'[0-9a-f]{32,64}',guest):
                    for row in con.execute('SELECT name,character_id FROM localro.guest_names WHERE guest=%s',(guest,)).fetchall():
                        try: con.execute('INSERT INTO localro.names VALUES(%s,%s,%s) ON CONFLICT DO NOTHING',(row['name'],a['id'],row['character_id']))
                        except psycopg.errors.UniqueViolation: pass
                    con.execute('DELETE FROM localro.guest_names WHERE guest=%s',(guest,))
            else:
                a=con.execute('SELECT * FROM localro.accounts WHERE lower(name)=lower(%s) FOR UPDATE',(name,)).fetchone()
                saved=a['password_hash'] if a else '0'*32+':'+'0'*128
                if not hmac.compare_digest(saved,password_hash(password,saved.split(':')[0])) or not a: raise Reject('credentials',401)
            if action=='register':native({}, {'op':'secondJobsValidate','next':doc})
            a=upgrade_projection(con,upgrade_second_jobs(con,a))
            raw=secrets.token_urlsafe(32)
            con.execute('INSERT INTO localro.sessions(token,account) VALUES(%s,%s)',(hashlib.sha256(raw.encode()).hexdigest(),a['id']))
            return save_reply(a)|{'token':raw}
        if action=='recover/check':
            name=b.get('name','');answers=valid_answers(b.get('answers'))
            if not isinstance(name,str) or not re.fullmatch(r'\w{3,16}',name): raise Reject('bad')
            a=con.execute('SELECT * FROM localro.accounts WHERE lower(name)=lower(%s) FOR UPDATE',(name,)).fetchone()
            if not a: raise Reject('credentials',401)
            if recover_attempts(con,a['id'])>=3: raise Reject('attempts',429)
            if not verify_answers(con,a,answers):
                recover_attempts(con,a['id'],failed=True); raise Reject('credentials',401)
            con.execute("DELETE FROM localro.services WHERE account=%s AND key='recover-attempts'",(a['id'],))
            ticket=secrets.token_urlsafe(24)
            con.execute('DELETE FROM localro.recovery_tickets WHERE account=%s',(a['id'],))
            con.execute('INSERT INTO localro.recovery_tickets(ticket,account) VALUES(%s,%s)',(hashlib.sha256(ticket.encode()).hexdigest(),a['id']))
            return {'ticket':ticket}
        if action=='recover':
            ticket=b.get('ticket');password=b.get('password','')
            if not isinstance(ticket,str) or not 8<=len(ticket)<=128 or not isinstance(password,str) or not 8<=len(password)<=128: raise Reject('bad')
            digest=hashlib.sha256(ticket.encode()).hexdigest()
            row=con.execute('SELECT * FROM localro.recovery_tickets WHERE ticket=%s AND expires>now() FOR UPDATE',(digest,)).fetchone()
            if not row: raise Reject('ticket',401)
            a=con.execute('UPDATE localro.accounts SET password_hash=%s WHERE id=%s RETURNING *',(password_hash(password),row['account'])).fetchone()
            con.execute('DELETE FROM localro.recovery_tickets WHERE ticket=%s',(digest,))
            con.execute('DELETE FROM localro.sessions WHERE account=%s',(a['id'],))
            a=upgrade_projection(con,upgrade_second_jobs(con,a))
            raw=secrets.token_urlsafe(32)
            con.execute('INSERT INTO localro.sessions(token,account) VALUES(%s,%s)',(hashlib.sha256(raw.encode()).hexdigest(),a['id']))
            return save_reply(a)|{'token':raw}
        if action in ('guest-name','guest-names'):
            guest=b.get('guest')
            if not isinstance(guest,str) or not re.fullmatch(r'[0-9a-f]{32,64}',guest): raise Reject('bad')
            if action=='guest-name':
                name=b.get('name');cid=b.get('char')
                if not isinstance(name,str) or not 1<=len(name)<=24 or not isinstance(cid,str) or not 1<=len(cid)<=80: raise Reject('bad')
                try:
                    con.execute('DELETE FROM localro.guest_names WHERE guest=%s AND character_id=%s',(guest,cid))
                    con.execute('INSERT INTO localro.guest_names VALUES(%s,%s,%s)',(name.casefold(),guest,cid))
                except psycopg.errors.UniqueViolation: raise Reject('nameTaken',409)
                return {'ok':True}
            chars=b.get('chars')
            if not isinstance(chars,list) or len(chars)>15: raise Reject('bad')
            for entry in chars:
                if not isinstance(entry,dict): raise Reject('bad')
                name=entry.get('name');cid=entry.get('id')
                if not isinstance(name,str) or not 1<=len(name)<=24 or not isinstance(cid,str) or not 1<=len(cid)<=80: raise Reject('bad')
                try:
                    con.execute('DELETE FROM localro.guest_names WHERE guest=%s AND character_id=%s',(guest,cid))
                    con.execute('INSERT INTO localro.guest_names VALUES(%s,%s,%s)',(name.casefold(),guest,cid))
                except psycopg.errors.UniqueViolation: raise Reject('nameTaken',409)
            return {'ok':True}
        if action in ('visit','crash'): return {'ok':True}
        a=authenticate(con,token); aid=a['id']
        if action=='logout':
            con.execute('DELETE FROM localro.sessions WHERE token=%s',(hashlib.sha256(token.encode()).hexdigest(),));return {'ok':True}
        if action=='save' and method=='GET': return save_reply(a)
        if action=='save' and method=='PUT':
            wid=b.get('wid');digest=hashlib.sha256(json.dumps(b,sort_keys=True,separators=(',',':')).encode()).hexdigest()
            if not isinstance(wid,str) or not re.fullmatch('[a-zA-Z0-9_-]{8,80}',wid): raise Reject('bad')
            old=con.execute('SELECT digest,reply FROM localro.writes WHERE account=%s AND wid=%s',(aid,wid)).fetchone()
            if old:
                if old['digest']!=digest: raise Reject('intent',409)
                return client_reply(old['reply'])
            if b.get('rev')!=a['rev']:
                base=b.get('rev')
                print(f'save_conflict code=revision wid={wid} base={base if type(base) is int else "invalid"} current={a["rev"]}',flush=True)
                raise Reject('conflict',409,rev=a['rev'],doc=a['doc'])
            if 'doc' in b: doc=valid_doc(b['doc'])
            else:
                patch=b.get('patch')
                if not isinstance(patch,dict): raise Reject('bad')
                doc=dict(a['doc'])
                for k,v in patch.items():
                    if v is None: doc.pop(k,None)
                    else: doc[k]=v
                valid_doc(doc)
            proof=None
            if b.get('run'):
                if not isinstance(b['run'],str) or not 1<=len(b['run'])<=80:raise Reject('bad')
                proof=con.execute('SELECT * FROM localro.runs WHERE id=%s AND account=%s',(b['run'],aid)).fetchone()
            elif isinstance(b.get('rk'),dict):
                if not isinstance(b['rk'].get('key'),str) or not 1<=len(b['rk']['key'])<=80:raise Reject('bad')
                proof=con.execute('SELECT * FROM localro.runs WHERE key=%s AND account=%s',(b['rk'].get('key'),aid)).fetchone()
            if b.get('run') and not proof:raise Reject('run',403)
            story_items=[]
            unfinished_story=None
            if b.get('run') and proof and RULES['stages'][proof['stage']].get('story'):
                offered=story_offer(con,a,proof,legacy=True)
                claim_key='story-claimed:'+proof['character_id']+':'+proof['stage']
                claimed=con.execute('SELECT 1 FROM localro.services WHERE account=%s AND key=%s',(aid,claim_key)).fetchone()
                validation=native(a['doc'],{'op':'storyValidate','next':doc,'char':proof['character_id'],'stage':proof['stage'],
                    'offer':offered,'consumed':bool(proof['result'] or claimed),'skip':proof['request'].get('skip') is True,'elapsed':max(0,time.time()-proof['started'].timestamp())})
                if offered.get('legacy') and validation['doc']!=doc:
                    con.execute('INSERT INTO localro.migrations(account,version,before_doc) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING',
                                (aid,'story-claim:'+proof['id'],Jsonb(doc)))
                doc=validation['doc'];story_items=validation['items']
                unfinished_story=validation.get('unfinishedStory')
                if story_items:con.execute('INSERT INTO localro.services VALUES(%s,%s,%s)',(aid,claim_key,Jsonb({'run':proof['id'],'uids':[item['uid'] for item in story_items]})))
            validate_projection(a['doc'],doc,story_items,drop=b.get('drop',[]),wipe=b.get('wipe',False))
            if b.get('wipe'):
                con.execute('INSERT INTO localro.migrations(account,version,before_doc) VALUES(%s,%s,%s)',(aid,'wipe:'+wid,Jsonb(a['doc'])))
            native(a['doc'],{'op':'secondJobsValidate','next':doc,'castle':bool(proof and proof['stage']=='prt_castle'),'growth':bool(proof),'storyItems':story_items})
            before_chars={c['id']:c for c in json.loads(a['doc'].get('characters.v1','[]'))}
            for character in json.loads(doc.get('characters.v1','[]')):
                before=before_chars.get(character['id'])
                if before and before['job']!=character['job']:
                    con.execute('INSERT INTO localro.migrations(account,version,before_doc) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING',(aid,LOCAL_VERSION+':'+character['id'],Jsonb(a['doc'])))
            if b.get('run'):
                run=con.execute('SELECT * FROM localro.runs WHERE id=%s AND account=%s FOR UPDATE',(b['run'],aid)).fetchone()
                if not run: raise Reject('run',403)
                con.execute('UPDATE localro.runs SET result=coalesce(result,%s) WHERE id=%s',(Jsonb({'settled':True}),run['id']))
            row=con.execute('UPDATE localro.accounts SET doc=%s,rev=rev+1 WHERE id=%s RETURNING *',(Jsonb(doc),aid)).fetchone()
            reply=client_reply({'rev':row['rev']})
            if unfinished_story:
                reply['unfinishedStory']=unfinished_story
                # Previously opened tabs only understand full-document corrections.
                if b.get('unfinishedStoryReceipt')!=1:reply['doc']=doc
            if proof and RULES['stages'][proof['stage']].get('story'):reply['storyItems']=story_items
            con.execute('INSERT INTO localro.writes VALUES(%s,%s,%s,%s)',(aid,wid,digest,Jsonb(reply)))
            return reply
        if action in ('enter','env'):return {'ok':True}
        if action=='questions':
            store_answers(con,aid,valid_answers(b.get('answers')))
            return {'ok':True}
        if action=='questions/decline':
            clear_answers(con,aid)
            return {'ok':True}
        if action=='name':
            name=b.get('name');cid=b.get('char')
            if not isinstance(name,str) or not 1<=len(name)<=24 or not isinstance(cid,str):raise Reject('bad')
            try:
                con.execute('DELETE FROM localro.names WHERE account=%s AND character_id=%s',(aid,cid))
                con.execute('INSERT INTO localro.names VALUES(%s,%s,%s)',(name.casefold(),aid,cid))
            except psycopg.errors.UniqueViolation:raise Reject('nameTaken',409)
            return {'ok':True}
        if action=='run':
            stage=b.get('stage');cid=b.get('char');key=b.get('key') or secrets.token_hex(10)
            chars=json.loads(a['doc'].get('characters.v1','[]'))
            if not isinstance(stage,str) or not any(c['id']==cid for c in chars):raise Reject('bad')
            if RULES['stages'].get(stage,{}).get('story') and (type(b.get('storyProtocol')) is not int or b['storyProtocol']!=1):raise Reject('storyVersion',426)
            old=con.execute('SELECT * FROM localro.runs WHERE account=%s AND key=%s',(aid,key)).fetchone()
            if old:
                if old['stage']!=stage or old['character_id']!=cid or old['request']!=b:raise Reject('intent',409)
                return run_reply(con,a,old)
            rid=secrets.token_urlsafe(24)
            con.execute('INSERT INTO localro.runs(id,account,key,character_id,stage,request) VALUES(%s,%s,%s,%s,%s,%s)',(rid,aid,key,cid,stage,Jsonb(b)))
            current=con.execute('SELECT * FROM localro.runs WHERE id=%s',(rid,)).fetchone()
            return run_reply(con,a,current)|{'inc':0}
        if action=='rare':return {'rare':False}
        if action=='op':
            op=b.get('op')
            if op in ('storyValidate','storyOffers','projectionNormalize'):raise Reject('unsupported',501)
            if op=='tick':return {'ok':True}
            if op=='gacha' and 'ball' not in b:
                # oT reads status and does not apply a save projection. Viewing
                # the NPC must not advance the authoritative save revision.
                return {'gacha':native(a['doc'],b)['gacha']}
            if op=='runstate':
                r=con.execute('SELECT result FROM localro.runs WHERE account=%s AND key=%s',(aid,b.get('key'))).fetchone()
                return {'s':'done' if r and r['result'] else 'open'}
            if op=='loot':
                r=con.execute('SELECT * FROM localro.runs WHERE account=%s AND key=%s FOR UPDATE',(aid,b.get('key'))).fetchone()
                if not r:raise Reject('run',403)
                intent=hashlib.sha256(json.dumps(b,sort_keys=True,separators=(',',':')).encode()).hexdigest()
                if r['result'] and 'granted' in r['result']:
                    if r['result'].get('intent')!=intent:raise Reject('intent',409)
                    return save_reply(a)|{'granted':r['result']['granted'],'again':True}
                validate_run(r,b)
                result=native(a['doc'],b,r|{'cap':run_cap(r['stage'],r['request'])})
                a=con.execute('UPDATE localro.accounts SET doc=%s,rev=rev+1 WHERE id=%s RETURNING *',(Jsonb(result['doc']),aid)).fetchone()
                receipt={'granted':result['granted'],'intent':intent}
                con.execute('UPDATE localro.runs SET result=%s WHERE id=%s',(Jsonb(receipt),r['id']))
                return save_reply(a)|{'granted':result['granted']}
            wid=b.get('wid')
            if not isinstance(wid,str) or not re.fullmatch('[a-zA-Z0-9_-]{8,80}',wid):raise Reject('bad')
            digest=hashlib.sha256(json.dumps(b,sort_keys=True,separators=(',',':')).encode()).hexdigest()
            old=con.execute('SELECT digest,reply FROM localro.writes WHERE account=%s AND wid=%s',(aid,wid)).fetchone()
            if old:
                if old['digest']!=digest:raise Reject('intent',409)
                return client_reply(old['reply'])
            result=native(a['doc'],b)
            a=con.execute('UPDATE localro.accounts SET doc=%s,rev=rev+1 WHERE id=%s RETURNING *',(Jsonb(result.pop('doc')),aid)).fetchone()
            reply=save_reply(a)|result
            con.execute('INSERT INTO localro.writes VALUES(%s,%s,%s,%s)',(aid,wid,digest,Jsonb(reply)))
            return reply
        if action=='mail':return {'mail':[],'unread':0,'pending':0}
        if action.startswith('mail/'):return {'ok':True}
        if action=='presets' or action.startswith('presets/'):
            cid=b.get('char');chars=json.loads(a['doc'].get('characters.v1','[]'))
            if not any(c['id']==cid for c in chars):raise Reject('missing',404)
            key='presets:'+cid
            row=con.execute('SELECT value FROM localro.services WHERE account=%s AND key=%s',(aid,key)).fetchone()
            slots=row['value'] if row else [None]*10
            if action=='presets':return {'presets':slots}
            if action=='presets/forget':slots=[None]*10
            else:
                slot=b.get('slot')
                if type(slot) is not int or not 0<=slot<10:raise Reject('bad')
                if action=='presets/save':
                    value=b.get('data')
                    if value is not None and (not isinstance(value,dict) or len(json.dumps(value))>4096):raise Reject('tooBig')
                    slots[slot]={'data':value,'name':slots[slot].get('name') if slots[slot] else None,'at':int(time.time()*1000)} if value is not None else None
                elif action=='presets/rename':
                    value=b.get('name')
                    if not slots[slot] or value is not None and (not isinstance(value,str) or len(value)>40):raise Reject('bad')
                    slots[slot]['name']=value
                else:raise Reject('bad')
            con.execute('INSERT INTO localro.services VALUES(%s,%s,%s) ON CONFLICT(account,key) DO UPDATE SET value=EXCLUDED.value',(aid,key,Jsonb(slots)))
            return {'ok':True,'name':b.get('name')}
        if action=='endless':return {k:v for k,v in native(a['doc'],{'op':'towerInfo','char':b.get('char')}).items() if k!='doc'}
        if action.startswith('endless/'):
            operation={'endless/upgrade':'towerUpgrade','endless/skills':'towerSkills','endless/floors/reset':'towerReset'}.get(action)
            if not operation:raise Reject('bad')
            wid=b.get('wid')
            if not isinstance(wid,str) or not re.fullmatch('[a-zA-Z0-9_-]{8,80}',wid):raise Reject('bad')
            digest=hashlib.sha256(json.dumps({'action':action,**b},sort_keys=True,separators=(',',':')).encode()).hexdigest()
            old=con.execute('SELECT digest,reply FROM localro.writes WHERE account=%s AND wid=%s',(aid,wid)).fetchone()
            if old:
                if old['digest']!=digest:raise Reject('intent',409)
                return old['reply']
            result=native(a['doc'],b|{'op':operation})
            row=con.execute('UPDATE localro.accounts SET doc=%s,rev=rev+1 WHERE id=%s RETURNING *',(Jsonb(result.pop('doc')),aid)).fetchone()
            reply=save_reply(row)|result
            con.execute('INSERT INTO localro.writes VALUES(%s,%s,%s,%s)',(aid,wid,digest,Jsonb(reply)))
            return reply
        if action=='ladder':return {'rows':[],'me':[],'season':'local'}
        if action=='lobbies':return {'lobbies':[{'id':1,'n':1,'max':2000}]}
        raise Reject('unsupported',501)

def run_cap(stage,request):
    if stage not in RULES['stages']:raise Reject('stage')
    definition=RULES['stages'][stage]
    mult=request.get('mult',1)
    if type(mult) not in (int,float) or not math.isfinite(mult) or not 1<=mult<=20:raise Reject('bad')
    return {'mob':max(4,math.ceil(4*mult)),'card':4,'boss':{RULES['monsters'][b['id']].get('group',b['id']):max(1,RULES['monsters'][b['id']].get('lootRolls',1)) for b in definition.get('bosses',[])}}

def validate_run(run,body):
    stage=RULES['stages'].get(run['stage'])
    if not stage:raise Reject('stage')
    seconds=body.get('secs');kills=body.get('kills')
    if type(seconds) not in (int,float) or not math.isfinite(seconds) or not 0<=seconds<=stage.get('runLength',3600)+60 or not isinstance(kills,dict):raise Reject('bad')
    elapsed=time.time()-run['started'].timestamp()
    speed=run['request'].get('speed',1)
    if type(speed) is not int or speed not in (1,2,3) or seconds>elapsed*speed+10:raise Reject('clock')
    # Membership (including skill summons) is checked by the original rule
    # registry in nativeTransaction before any loot or account write commits.
    if any(type(n) is not int or n<0 for n in kills.values()):raise Reject('kills')
    if sum(kills.values())>max(100,seconds*100):raise Reject('kills')

async def api(request):
    try:
        origin=request.headers.get('Origin')
        if origin and origin!=f'{request.scheme}://{request.host}':raise Reject('origin',403)
        action=request.match_info['action']
        if request.method not in ('GET','POST','PUT'):raise Reject('method',405)
        if action in ('register','login','recover','recover/check'):
            q=limits[request.remote];now=time.monotonic()
            while q and q[0]<now-60:q.popleft()
            if len(q)>=24:raise Reject('rate',429)
            q.append(now)
        b=dict(request.query) if request.method=='GET' else await request.json()
        if not isinstance(b,dict):raise Reject('bad')
        bounded(b)
        value=await asyncio.to_thread(dispatch,request.method,action,b,request.headers.get('x-session',''))
        return web.json_response(value,headers={'Cache-Control':'no-store'})
    except Reject as e:return web.json_response(e.body,status=e.status)
    except (ValueError,TypeError,KeyError,OverflowError):return web.json_response({'error':'bad'},status=400)
    except Exception as e:
        print(f'api_error stage={request.match_info.get("action")} type={type(e).__name__}',flush=True)
        return web.json_response({'error':'server'},status=500)

async def socket(request):
    if request.query.get('endless')=='1':return await tower.websocket(request,connect,authenticate,Reject)
    ws=web.WebSocketResponse(max_msg_size=32768,heartbeat=30)
    await ws.prepare(request)
    uid=None
    async for msg in ws:
        if msg.type!=WSMsgType.TEXT:continue
        try:
            data=json.loads(msg.data);bounded(data)
            if uid is None:
                if data.get('t')!='hello':await ws.close(code=1008);break
                def auth():
                    with connect() as con:return authenticate(con,data.get('token',''))['id']
                uid=await asyncio.to_thread(auth)
                await ws.send_json({'t':'welcome','id':str(uid),'players':[],'channel':1})
                await ws.send_json({'t':'friends','list':[],'asks':[]})
            elif data.get('t')=='channels':await ws.send_json({'t':'channels','c':[{'id':1,'n':1}],'me':1})
        except (ValueError,Reject):await ws.close(code=1008);break
    return ws

async def index(request):return web.FileResponse(ROOT/'client/index.html')

def main():
    with connect() as con:con.execute((ROOT/'standalone-schema.sql').read_text('utf8'))
    host=os.environ.get('COFFEE_HOST','0.0.0.0')
    port=int(os.environ.get('COFFEE_PORT','8786'))
    app=web.Application(client_max_size=8*1024*1024)
    app.router.add_route('*','/api/{action:.*}',api)
    app.router.add_get('/ws',socket)
    app.router.add_get('/ws-run',socket)
    app.router.add_get('/',index)
    app.router.add_static('/',ROOT/'client',show_index=False)
    print(f'Coffee RO listening on http://{host}:{port}/ (LAN: use this machine\'s IP)',flush=True)
    web.run_app(app,host=host,port=port,access_log=None)

if __name__=='__main__':main()
