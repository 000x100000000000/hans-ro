"""Server-side single-player expedition. Coordinates are original GAT cells."""
import json
import math
import random
import struct
import uuid
from pathlib import Path
from db import GameError

PUBLIC = Path(__file__).parent/"public"
FIELD = json.loads((PUBLIC/"data/field.json").read_text("utf8"))
JOBS = {j["id"]:j for j in FIELD["jobs"]}
STATS = ("str","agi","vit","int","dex","luk")
FIELD["monsters"]["mandragora"] = dict(id="mandragora",name="Mandragora",hp=160,speed=0,damage=10,exp=4,radius=16)
SKILLS = {
    "firebolt":("火箭術",1.3,380,10.580625*.95), "coldbolt":("冰箭術",1.6,380,10.580625),
    "lightning":("雷擊術",2.2,380,10.580625*1.21), "soul_strike":("聖靈召喚",1.7,420,12.9375),
    "napalm":("心靈爆破",1.2,380,28.75),"bash":("狂擊",.9,100,122.5),
    "double_strafe":("二連矢",.9,600,56*.85/1.5),"heal":("治癒術",5.5,145,30),
    "envenom":("施毒",.5,85,92/1.5),"mammonite":("金錢攻擊",4.5,120,142.5),
    "tornado_kick":("旋風踢",2.2,105,24),"shuriken":("投擲飛鏢",.8,420,13),
    "triple_action":("三連擊",1,540,12),"attack":("普通攻擊",.85,85,18),
}
WEAPONS = dict(swordsman="短劍",mage="手杖",archer="短弓",acolyte="鈍器",thief="短刀",merchant="手斧",taekwon="護腕",ninja="忍刀",gunslinger="左輪手槍")


class Grid:
    def __init__(self,name):
        data=(PUBLIC/"maps"/(name+".grid")).read_bytes()
        self.w,self.h=struct.unpack_from("<II",data)
        self.cells=data[8:8+self.w*self.h]

    def open(self,x,z):
        col,row=math.floor(x+self.w/2),math.floor(z+self.h/2)
        return 0<=col<self.w and 0<=row<self.h and self.cells[row*self.w+col]==49

    def move(self,obj,dx,dz):
        if self.open(obj["x"]+dx,obj["z"]): obj["x"]+=dx
        if self.open(obj["x"],obj["z"]+dz): obj["z"]+=dz

GRID=Grid("prt_fild08")


def sheet(body):
    job=body.get("job")
    stats=body.get("stats",{})
    if job not in JOBS or not isinstance(stats,dict) or set(stats)!=set(STATS):
        raise GameError("職業或配點有誤")
    if any(type(v) is not int or not 1<=v<=99 for v in stats.values()):
        raise GameError("素質必須是 1 至 99 的整數")
    cost=sum(sum(2+(i-1)//10 for i in range(1,v)) for v in stats.values())
    if cost>48: raise GameError("起始素質超過 48 點")
    look={k:body.get(k,default) for k,default in (("sex","m"),("hair",1),("hairColor",0),("clothColor",0))}
    if look["sex"] not in ("m","f") or look["hair"] not in range(1,7) or any(look[k] not in range(4) for k in ("hairColor","clothColor")):
        raise GameError("外觀設定有誤")
    return dict(job=job,stats=stats,**look,level=1,jobLevel=1,exp=0,jobExp=0,zeny=0,wins=0,
                inventory=[dict(id="starter",name=WEAPONS[job],power=0)],equipped="starter")


def begin(c,speed):
    job=JOBS[c["job"]]
    hp=job["hp"]+4*c["stats"]["vit"]
    weapon=next((x["power"] for x in c["inventory"] if x["id"]==c["equipped"]),0)
    return dict(x=0.,z=0.,hp=hp,maxHp=hp,speed=speed,time=0.,kills=0,xp=0,level=1,gemTotal=0,
                nextXp=5,skills={job["start"]:1},cooldowns={},mobs=[],gems=[],events=[],pending=[],choices=[],
                spawn=0.,boss=0,nextId=0,lastHit=-1.,status="active",power=weapon,boost=0,haste=0,seq=0)


def spawn(s,kind,boss=False):
    d=FIELD["monsters"][kind]
    for _ in range(24):
        angle=random.random()*math.tau
        radius=random.uniform(9,14)
        x=s["x"]+math.cos(angle)*radius; z=s["z"]+math.sin(angle)*radius
        if GRID.open(x,z): break
    else: return False
    s["nextId"]+=1
    life=d["hp"]*(1+s["time"]/240) if not boss else d["hp"]
    s["mobs"].append(dict(id=s["nextId"],kind=kind,x=x,z=z,hp=life,maxHp=life,boss=boss,slow=0,poison=0))
    return True


def emit(s,skill,m,delay,damage,extra=None):
    event=dict(skill=skill,actorX=s["x"],actorZ=s["z"],x=m["x"],z=m["z"],id=m["id"],delay=delay)
    s["events"].append(event)
    s["pending"].append(dict(id=m["id"],at=s["time"]+delay,damage=damage,skill=skill))


def cast(s,c):
    job=JOBS[c["job"]]
    scale_stat={"melee":"str","magic":"int","ranged":"dex"}[job["scaling"]]
    for skill,rank in {"attack":1,**s["skills"]}.items():
        if s["cooldowns"].get(skill,0)>s["time"]: continue
        _,cd,reach,base=SKILLS[skill]
        if skill=="attack" and job["scaling"] in ("magic","ranged"): reach=330
        pool=sorted((m for m in s["mobs"] if math.hypot(m["x"]-s["x"],m["z"]-s["z"])*32<=reach),
                    key=lambda m:(m["x"]-s["x"])**2+(m["z"]-s["z"])**2)
        if skill=="heal":
            s["hp"]=min(s["maxHp"],s["hp"]+8+rank*3)
        elif not pool: continue
        s["cooldowns"][skill]=s["time"]+cd/max(1,1+s["haste"]*.12)
        damage=(base+s["power"])*(1+.045*c["stats"][scale_stat])*(1+s["boost"]*.18)
        if skill in ("firebolt","coldbolt","lightning"):
            count=(2 if skill=="coldbolt" else 1)+(rank//2 if skill=="lightning" else (rank-1)//2)
            damage*=1+.25*((rank-1)//2 if skill=="lightning" else rank//2)
            for target in random.sample(pool,min(count,len(pool))):
                for i in range(1+(rank-1)//4): emit(s,skill,target,.45+i*.15,damage)
        elif skill in ("double_strafe","soul_strike") and pool:
            count=2 if skill=="double_strafe" else 2+rank
            for i in range(count): emit(s,skill,pool[0],(.13+i*.05) if skill=="double_strafe" else (.25+i*.15),damage*(1+.12*(rank-1)))
        else:
            count=len(pool) if skill in ("heal","tornado_kick") else 3 if skill=="triple_action" else 1
            for target in pool[:count]: emit(s,skill,target,.1,damage*(1+.15*(rank-1)))


def upgrade_options(s,c):
    options=[JOBS[c["job"]]["start"],"power","haste","vitality"]
    if c["job"]=="mage": options+=["coldbolt","lightning","soul_strike","napalm"]
    return random.sample(options,3)


def choose(s,key):
    if key not in s["choices"]: raise GameError("這張卡片不在本次選項中")
    if key=="power": s["boost"]+=1
    elif key=="haste": s["haste"]+=1
    elif key=="vitality":
        s["maxHp"]+=20; s["hp"]=min(s["maxHp"],s["hp"]+40)
    else: s["skills"][key]=s["skills"].get(key,0)+1
    s["choices"]=[]


def step(s,c,dx,dz,dt):
    if s["status"]!="active" or s["choices"]: return
    s["time"]+=dt
    norm=max(1,math.hypot(dx,dz))
    speed=JOBS[c["job"]]["speed"]/32
    GRID.move(s,dx/norm*speed*dt,dz/norm*speed*dt)
    wave=next((w for w in FIELD["waves"] if s["time"]<w["to"]),FIELD["waves"][-1])
    s["spawn"]+=dt*wave["perSecond"]
    while s["spawn"]>=1:
        s["spawn"]-=1
        if len(s["mobs"])<wave["maxAlive"]: spawn(s,random.choice(wave["pool"]))
    bosses=FIELD["bosses"]
    if s["boss"]<len(bosses) and s["time"]>=bosses[s["boss"]]["t"] and spawn(s,bosses[s["boss"]]["id"],True): s["boss"]+=1
    cast(s,c)
    by_id={m["id"]:m for m in s["mobs"]}
    future=[]
    for hit in s["pending"]:
        if hit["at"]>s["time"]: future.append(hit); continue
        m=by_id.get(hit["id"])
        if m:
            m["hp"]-=hit["damage"]
            if hit["skill"]=="coldbolt": m["slow"]=s["time"]+1.7
            if hit["skill"]=="envenom": m["poison"]=s["time"]+2
    s["pending"]=future
    active=[]
    for m in s["mobs"]:
        data=FIELD["monsters"][m["kind"]]
        if m["poison"]>s["time"]: m["hp"]-=8*dt
        if m["hp"]<=0:
            s["kills"]+=1; s["gems"].append([m["x"],m["z"],data["exp"]])
            if m["kind"]=="mastering": s["status"]="victory"
            continue
        vx,vz=s["x"]-m["x"],s["z"]-m["z"]
        distance=max(.001,math.hypot(vx,vz))
        stride=min(distance,data["speed"]*dt/32*(.45 if m["slow"]>s["time"] else 1))
        GRID.move(m,vx/distance*stride,vz/distance*stride)
        if distance<.85 and s["time"]-s["lastHit"]>.55:
            s["hp"]=max(0,s["hp"]-max(1,data["damage"]-JOBS[c["job"]]["armor"])); s["lastHit"]=s["time"]
        active.append(m)
    s["mobs"]=active
    remaining=[]
    for gem in s["gems"]:
        if math.hypot(s["x"]-gem[0],s["z"]-gem[1])<2:
            s["xp"]+=gem[2]; s["gemTotal"]+=gem[2]
        else: remaining.append(gem)
    s["gems"]=remaining
    if s["hp"]<=0 or s["time"]>=900: s["status"]="defeat"
    if s["xp"]>=s["nextXp"] and s["status"]=="active":
        s["xp"]-=s["nextXp"]; s["level"]+=1; s["nextXp"]=4+s["level"]*3; s["choices"]=upgrade_options(s,c)


def rewards(c,s):
    c=dict(c); c.pop("name",None); c.pop("id",None)
    xp=s["gemTotal"]+s["kills"]; coins=s["kills"]//2
    c["exp"]+=xp; c["jobExp"]+=xp; c["zeny"]+=coins
    while c["exp"]>=20*c["level"]:
        c["exp"]-=20*c["level"]; c["level"]+=1
    while c["jobExp"]>=25*c["jobLevel"] and c["jobLevel"]<12:
        c["jobExp"]-=25*c["jobLevel"]; c["jobLevel"]+=1
    loot=None
    if s["kills"]>=8 and len(c["inventory"])<80:
        loot=dict(id=uuid.uuid4().hex,name="精製"+WEAPONS[c["job"]],power=2+min(24,s["kills"]//12))
        c["inventory"]=[*c["inventory"],loot]
    if s["status"]=="victory": c["wins"]+=1
    return c,dict(status=s["status"],time=round(s["time"]),kills=s["kills"],xp=xp,zeny=coins,loot=loot)
