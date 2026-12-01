"""Authenticated tower transport backed by the original deterministic engine."""
import asyncio
import json
from pathlib import Path
import secrets
from aiohttp import web,WSMsgType
from psycopg.types.json import Jsonb

ROOT=Path(__file__).resolve().parent
slots=asyncio.Semaphore(4)

class Worker:
    def __init__(self,process):self.process=process
    @classmethod
    async def start(cls):
        return cls(await asyncio.create_subprocess_exec('node','--max-old-space-size=256',str(ROOT/'scripts/native-tower.mjs'),stdin=asyncio.subprocess.PIPE,stdout=asyncio.subprocess.PIPE,stderr=asyncio.subprocess.DEVNULL,limit=8*1024*1024))
    async def call(self,body):
        self.process.stdin.write(json.dumps(body,separators=(',',':')).encode()+b'\n');await self.process.stdin.drain()
        line=await asyncio.wait_for(self.process.stdout.readline(),20)
        if not line:raise RuntimeError('engine_exit')
        value=json.loads(line)
        if not value.get('ok'):raise RuntimeError(value.get('error','engine')[:120])
        return value
    async def close(self):
        if self.process.returncode is None:
            self.process.terminate()
            try:await asyncio.wait_for(self.process.wait(),3)
            except asyncio.TimeoutError:self.process.kill();await self.process.wait()

async def websocket(request,connect,authenticate,Reject):
    origin=request.headers.get('Origin')
    if origin and origin!=f'{request.scheme}://{request.host}':return web.json_response({'error':'origin'},status=403)
    ws=web.WebSocketResponse(max_msg_size=256*1024,heartbeat=30)
    await ws.prepare(request)
    worker=None;row=None;aid=None
    async with slots:
        try:
            first=await asyncio.wait_for(ws.receive(),10)
            if first.type!=WSMsgType.TEXT:raise RuntimeError('hello')
            hello=json.loads(first.data)
            def load():
                with connect() as con:
                    account=authenticate(con,hello.get('token',''))
                    if hello.get('t')=='start':
                        cid=hello.get('charId');chars=json.loads(account['doc'].get('characters.v1','[]'))
                        if not any(c['id']==cid for c in chars):raise Reject('missing',403)
                        if type(hello.get('wave')) is not int or not 1<=hello['wave']<=10000:raise Reject('wave')
                        rid=secrets.token_urlsafe(24);seed=secrets.randbelow(2147483646)+1
                        return account,{'id':rid,'account':account['id'],'character_id':cid,'seed':seed,'wave':hello['wave'],'initial':account['doc'],'packets':[],'status':None},True
                    if hello.get('t')=='resume':
                        r=con.execute('SELECT * FROM localro.tower_runs WHERE id=%s AND account=%s',(hello.get('run'),account['id'])).fetchone()
                        if not r:raise Reject('gone',404)
                        return account,r,False
                    raise Reject('hello')
            account,row,new=await asyncio.to_thread(load);aid=account['id']
            if row['status'] is not None:
                await ws.send_json({'t':'saved','status':row['status']['status']});return ws
            worker=await Worker.start()
            initial=await worker.call({'op':'start','doc':row['initial'],'char':row['character_id'],'seed':row['seed'],'wave':row['wave']})
            info=initial['info']
            if new:
                def insert():
                    with connect() as con:
                        con.execute('INSERT INTO localro.tower_runs(id,account,character_id,seed,wave,initial) VALUES(%s,%s,%s,%s,%s,%s)',(row['id'],aid,row['character_id'],row['seed'],row['wave'],Jsonb(row['initial'])))
                await asyncio.to_thread(insert)
                await ws.send_json({'t':'started','run':row['id'],'char':info['char'],'seed':row['seed'],'wave':row['wave'],'last':info['max'],'best':info['progress']['best']})
            else:
                for packet in row['packets']:await worker.call(packet|{'op':'in'})
                state=await worker.call({'op':'state'})
                await ws.send_json({'t':'resumed','ticks':state['ticks'],'checks':state['checks']})
            packets=list(row['packets'])
            async for message in ws:
                if message.type!=WSMsgType.TEXT:continue
                b=json.loads(message.data)
                if b.get('t')=='ping':await ws.send_json({'t':'pong'});continue
                if b.get('t')=='in':
                    await worker.call(b|{'op':'in'})
                    if len(packets)>=10000 or sum(len(json.dumps(p)) for p in packets)+len(message.data)>8*1024*1024:raise RuntimeError('size')
                    packets.append(b)
                    def checkpoint():
                        with connect() as con:con.execute('UPDATE localro.tower_runs SET packets=%s WHERE id=%s AND account=%s AND status IS NULL',(Jsonb(packets),row['id'],aid))
                    await asyncio.to_thread(checkpoint)
                elif b.get('t')=='end':
                    for attempt in range(3):
                        def current():
                            with connect() as con:return con.execute('SELECT doc,rev FROM localro.accounts WHERE id=%s',(aid,)).fetchone()
                        saved=await asyncio.to_thread(current)
                        final=await worker.call({'op':'finish','doc':saved['doc'],'char':row['character_id'],'claim':b.get('claim')})
                        receipt={'status':'pending' if final['claim']['cleared'] else 'empty',**final['claim']}
                        def commit():
                            with connect() as con:
                                r=con.execute('SELECT status FROM localro.tower_runs WHERE id=%s AND account=%s FOR UPDATE',(row['id'],aid)).fetchone()
                                if r['status']:return r['status']
                                a=con.execute('SELECT rev FROM localro.accounts WHERE id=%s FOR UPDATE',(aid,)).fetchone()
                                if a['rev']!=saved['rev']:return None
                                con.execute('UPDATE localro.accounts SET doc=%s,rev=rev+1 WHERE id=%s',(Jsonb(final['doc']),aid))
                                con.execute('UPDATE localro.tower_runs SET status=%s WHERE id=%s',(Jsonb(receipt),row['id']))
                                return receipt
                        result=await asyncio.to_thread(commit)
                        if result is not None:break
                    if result is None:raise RuntimeError('conflict')
                    await ws.send_json({'t':'saved','status':result['status']});break
                else:raise RuntimeError('message')
        except (Reject,ValueError,RuntimeError,asyncio.TimeoutError) as error:
            code=str(error) if isinstance(error,RuntimeError) else 'transport'
            print(f'tower_error stage={code[:100]}',flush=True)
            if row is not None and aid is not None and isinstance(error,(RuntimeError,ValueError)):
                def failed():
                    with connect() as con:con.execute('UPDATE localro.tower_runs SET status=%s WHERE id=%s AND account=%s AND status IS NULL',(Jsonb({'status':'error','stage':code[:100]}),row['id'],aid))
                await asyncio.to_thread(failed)
            if not ws.closed:await ws.send_json({'t':'error','why':'gone' if row is not None else 'net'})
        finally:
            if worker:await worker.close()
            await ws.close()
    return ws
