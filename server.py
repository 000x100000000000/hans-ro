import hashlib
import hmac
import json
import math
import os
import re
import secrets
import threading
import time
import uuid
from collections import deque
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from db import Database, GameError, ROOT
import game

database=None
games={}
lock=threading.RLock()
attempts={}


def password_hash(password,salt):
    return hashlib.scrypt(password.encode(),salt=bytes.fromhex(salt),n=2**14,r=8,p=1).hex()


def name(value):
    if not isinstance(value,str) or not re.fullmatch(r"[\w\-]{2,16}",value):
        raise GameError("名稱需為 2 至 16 個中英文字、數字、底線或連字號")
    return value


class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kw):
        super().__init__(*args,directory=str(ROOT/"public"),**kw)

    def list_directory(self,path):
        self.send_error(404)

    def output(self,obj,status=200,cookie=None):
        data=json.dumps(obj,separators=(",",":"),ensure_ascii=False).encode()
        self.send_response(status); self.send_header("Content-Type","application/json; charset=utf-8")
        self.send_header("Content-Length",str(len(data))); self.send_header("Cache-Control","no-store")
        if cookie: self.send_header("Set-Cookie",cookie)
        self.end_headers(); self.wfile.write(data)

    def do_GET(self):
        path=urlsplit(self.path).path
        if path=="/api/health": return self.handle_api("health",{})
        if path=="/api/roster": return self.handle_api("roster",{})
        if path.startswith("/api/"): return self.output({"error":"找不到 API"},404)
        return super().do_GET()

    def do_POST(self):
        try:
            origin=self.headers.get("Origin")
            if origin and urlsplit(origin).netloc!=self.headers.get("Host"):
                raise GameError("來源不符",403)
            if self.headers.get_content_type()!="application/json": raise GameError("需要 JSON",415)
            length=int(self.headers.get("Content-Length","0"))
            if not 0<length<=32768: raise GameError("資料長度有誤",413)
            body=json.loads(self.rfile.read(length))
            if not isinstance(body,dict): raise GameError("資料格式錯誤")
        except (ValueError,GameError) as e:
            return self.output({"error":str(e)},getattr(e,"status",400))
        self.handle_api(urlsplit(self.path).path.removeprefix("/api/"),body)

    def handle_api(self,action,body):
        try:
            with lock: result,cookie=self.dispatch(action,body)
            self.output(result,cookie=cookie)
        except GameError as e: self.output({"error":str(e)},e.status)
        except (TypeError,ValueError,KeyError,OverflowError): self.output({"error":"欄位有誤"},400)
        except (ConnectionAbortedError,BrokenPipeError,ConnectionResetError): pass
        except Exception as e:
            print(type(e).__name__,str(e)[:500],flush=True); self.output({"error":"資料操作失敗，請重試"},500)

    def dispatch(self,a,b):
        jar=SimpleCookie(self.headers.get("Cookie",""))
        token=hashlib.sha256((jar["coffee"].value if "coffee" in jar else "").encode()).hexdigest()
        def call(action,**data): return database.call(action,token=token,**data)
        if a=="health": return database.call("health"),None
        if a in ("register","login"):
            username=name(b.get("name")); pw=b.get("password")
            if not isinstance(pw,str) or not 6<=len(pw)<=128: raise GameError("密碼長度為 6 至 128 字")
            key=self.client_address[0]; now=time.monotonic(); window=attempts.setdefault(key,deque())
            while window and now-window[0]>60: window.popleft()
            if len(window)>=24: raise GameError("嘗試次數過多，請稍候一分鐘",429)
            window.append(now)
            raw=secrets.token_urlsafe(32); token=hashlib.sha256(raw.encode()).hexdigest()
            if a=="register":
                salt=secrets.token_hex(16); call("register",name=username,password_hash=salt+":"+password_hash(pw,salt))
            else:
                record=database.call("find_login",name=username)
                saved=record["password_hash"] if record else "0"*32+":"+"0"*128
                salt,check=saved.split(":")
                if not hmac.compare_digest(check,password_hash(pw,salt)) or not record: raise GameError("帳號或密碼錯誤",401)
                call("login",uid=record["id"],password_hash=saved)
            return {"ok":True},f"coffee={raw}; HttpOnly; SameSite=Strict; Path=/; Max-Age=1209600"
        if a=="logout":
            for rid,g in list(games.items()):
                if g["token"]==token:
                    call("checkpoint",cid=g["cid"],rid=rid,state=g["s"],seq=g["s"]["seq"])
                    games.pop(rid,None)
            call("logout"); return {}, "coffee=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"
        if a=="roster": return call(a),None
        if a=="create": return call(a,name=name(b.get("name")),sheet=game.sheet(b)),None
        cid=int(b.get("cid",0))
        if a=="equip": return call(a,cid=cid,item=b.get("item")),None
        if a=="start":
            speed=b.get("speed",1)
            if type(speed) is not int or speed not in (1,2,3): raise GameError("遠征速度有誤")
            c=call("character",cid=cid)
            row=call("start",rid=str(uuid.uuid4()),cid=cid,state=game.begin(c,speed))
            rid=row["rid"]; previous=games.get(rid)
            if previous:
                previous["token"]=token; previous["clock"]=time.monotonic()
            else:
                games[rid]={"s":row["state"],"c":c,"cid":cid,"token":token,"clock":time.monotonic(),"save":time.monotonic()}
            return {"rid":rid,"state":games[rid]["s"]},None
        if a not in ("tick","choice","finish","pause"): raise GameError("找不到操作",404)
        rid=str(uuid.UUID(str(b.get("rid",""))))
        g=games.get(rid)
        if not g or g["token"]!=token or g["cid"]!=cid:
            row=call("resume",cid=cid,rid=rid)
            if row["result"]: return {"result":row["result"]},None
            if g: raise GameError("這場遠征已在另一個登入階段開啟",409)
            g=games[rid]={"s":row["state"],"c":call("character",cid=cid),"cid":cid,"token":token,"clock":time.monotonic(),"save":0}
        s=g["s"]; now=time.monotonic()
        if a=="tick":
            dx=float(b.get("x",0)); dz=float(b.get("z",0))
            if not all(math.isfinite(v) and abs(v)<=1 for v in (dx,dz)): raise GameError("移動輸入有誤")
            dt=min(.4,max(0,now-g["clock"]))*s["speed"]; s["events"]=[]
            while dt>0:
                part=min(.05,dt); game.step(s,g["c"],dx,dz,part); dt-=part
        elif a=="choice": game.choose(s,b.get("key"))
        elif a=="finish" and s["status"]=="active": s["status"]="retreat"
        g["clock"]=now; s["seq"]+=1
        if s["status"]!="active":
            new_sheet,result=game.rewards(g["c"],s)
            receipt=call("finish",cid=cid,rid=rid,sheet=new_sheet,result=result,state=s)
            games.pop(rid,None); return {"result":receipt},None
        if now-g["save"]>=8 or a in ("choice","pause"):
            call("checkpoint",cid=cid,rid=rid,state=s,seq=s["seq"]); g["save"]=now
        return {"state":s},None

    def log_message(self,fmt,*args):
        if "/api/tick " not in str(args): super().log_message(fmt,*args)


if __name__=="__main__":
    database=Database()
    port=int(os.getenv("COFFEE_PORT","8786")); host=os.getenv("COFFEE_HOST","127.0.0.1")
    server=ThreadingHTTPServer((host,port),Handler)
    print(f"Coffee Survivors http://{host}:{port}/ | PostgreSQL",flush=True)
    server.serve_forever()
