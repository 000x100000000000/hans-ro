import * as THREE from 'three';
import {GLTFLoader} from './vendor/three/loaders/GLTFLoader.js';
import {mergeGeometries} from './vendor/three/utils/BufferGeometryUtils.js';
import {asset,person,drawSprite,direction,picture,drawStr} from './art.js';

const mapCache=new Map(), library=new Map(), pending=new Set();
const lookup=(key,load)=>{if(!library.has(key)&&!pending.has(key)){pending.add(key);load().then(v=>library.set(key,v)).catch(console.warn)}
  return library.get(key)};
const mobArt=id=>lookup(id,()=>asset(id));
const locationNames={prontera:"普隆德拉",prt_fild08:"普隆德拉原野"};
const npcs=[{kind:"npc_teleporter",name:"遠征嚮導",x:3,z:22,action:"expedition"},{kind:"npc_weapon_master",name:"武器商人",x:-3,z:22,action:"inventory"}];
let renderer,scene,camera,mapName,grid,group,player,hero,callback,frameId,prev=0,heading=0,clock=0,attackAt=0;
let state=null,pos={x:0,z:20},moving=false,stick=null,fx=[],walkTo=null,active=false,drawAt=0;
const keys=new Set(),map=document.querySelector("#map"),overlay=document.querySelector("#actors"),ctx=overlay.getContext("2d");
const vector=new THREE.Vector3(),tracked=new Map();
function prepareModel(gltf) {
  const root=gltf.scene;root.updateMatrixWorld(true);
  const buckets=new Map(), structures=new THREE.Group();
  root.traverse(obj=>{
    if(!obj.isMesh)return;
    const mats=Array.isArray(obj.material)?obj.material:[obj.material];
    if(mats.length!==1){const copy=obj.clone(false);copy.matrix.copy(obj.matrixWorld);copy.matrixAutoUpdate=false;structures.add(copy);return}
    const mat=mats[0];let geo=obj.geometry.clone().applyMatrix4(obj.matrixWorld);
    if(!geo.index){const indexes=Array.from({length:geo.attributes.position.count},(_,i)=>i);geo.setIndex(indexes)}
    for(const attr of Object.keys(geo.attributes))if(!["position","normal","uv","color"].includes(attr))geo.deleteAttribute(attr);
    const signature=mat.uuid+Object.keys(geo.attributes).sort().join(",");
    if(!buckets.has(signature))buckets.set(signature,{mat,geos:[]});
    buckets.get(signature).geos.push(geo);
  });
  for(const {mat,geos} of buckets.values()){
    const merged=geos.length===1?geos[0]:mergeGeometries(geos);
    if(merged){structures.add(new THREE.Mesh(merged,mat));if(geos.length>1)geos.forEach(g=>g.dispose())}
    else for(const g of geos)structures.add(new THREE.Mesh(g,mat));
  }
  return structures;
}
async function loadMap(name) {
  if(!mapCache.has(name))mapCache.set(name,Promise.all([new GLTFLoader().loadAsync("/maps/"+name+".glb"),fetch("/maps/"+name+".grid").then(r=>r.arrayBuffer())]).then(([model,raw])=>{
    let header=new DataView(raw),w=header.getUint32(0,true),h=header.getUint32(4,true);
    return {group:prepareModel(model),grid:{w,h,cells:new Uint8Array(raw,8,w*h),height:new DataView(raw,8+w*h)}};
  }).catch(e=>{mapCache.delete(name);throw e}));
  return mapCache.get(name);
}
function cell(x,z){const col=Math.floor(x+grid.w/2),row=Math.floor(z+grid.h/2);return col>=0&&row>=0&&col<grid.w&&row<grid.h?row*grid.w+col:-1}
function floor(x,z){const i=cell(x,z);return i<0?0:grid.height.getFloat32(i*4,true)}
function open(x,z){const i=cell(x,z);return i>=0&&grid.cells[i]===49}
function project(x,z,y=0){vector.set(x,floor(x,z)+y,z).project(camera);return [(vector.x+1)*overlay.width/2,(1-vector.y)*overlay.height/2]}
export function intent(){
  let x=Number(keys.has("d")||keys.has("arrowright"))-Number(keys.has("a")||keys.has("arrowleft"))+(stick?.x||0);
  let z=Number(keys.has("s")||keys.has("arrowdown"))-Number(keys.has("w")||keys.has("arrowup"))+(stick?.z||0);
  if(walkTo&&!x&&!z){const dx=walkTo.x-pos.x,dz=walkTo.z-pos.z,r=Math.hypot(dx,dz);if(r<.3)walkTo=null;else{x=dx/r;z=dz/r}}
  else if(x||z)walkTo=null;
  const n=Math.max(1,Math.hypot(x,z));return {x:x/n,z:z/n};
}
export function pauseMove(){keys.clear();stick=null;walkTo=null;document.querySelector("#stick").hidden=true}
export function stop(){active=false;cancelAnimationFrame(frameId);pauseMove();state=null;tracked.clear();fx=[]}
export async function enter(name,c,onAction,initial=null){
  stop();player=c;callback=onAction;
  if(!renderer){
    renderer=new THREE.WebGLRenderer({canvas:map,antialias:false,powerPreference:"high-performance"});
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.4));renderer.setClearColor(0xb5c6bf);
    scene=new THREE.Scene();scene.add(new THREE.HemisphereLight(0xfffaf1,0xccdbce,2.15));
    const sun=new THREE.DirectionalLight(0xfff4d8,1.25);sun.position.set(-30,70,30);scene.add(sun);
    camera=new THREE.OrthographicCamera(-20,20,15,-15,.1,470);
  }
  const [data,p]=await Promise.all([loadMap(name),person(c)]);
  if(group)scene.remove(group);group=data.group;scene.add(group);grid=data.grid;hero=p;
  state=initial;mapName=name;pos=initial?{x:initial.x,z:initial.z}:{x:0,z:20};
  heading=0;prev=0;active=true;resize();frameId=requestAnimationFrame(draw);
}
function resize(){if(!renderer)return;const w=overlay.clientWidth||innerWidth,h=overlay.clientHeight||innerHeight;renderer.setSize(w,h,false);overlay.width=w;overlay.height=h;
  const half=Math.max(8,Math.min(14,h/65));camera.left=-half*w/h;camera.right=half*w/h;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix()}
window.addEventListener("resize",resize);
export function update(s){
  if(!active)return; state=s;
  const now=performance.now()/1000;
  for(const e of s.events||[]){fx.push({...e,start:now,side:Math.random()<.5?-1:1});attackAt=now+.27}
}
function drawText(t,x,y){ctx.font="bold 13px system-ui";ctx.textAlign="center";ctx.strokeStyle="#152333";ctx.lineWidth=3;ctx.strokeText(t,x,y);ctx.fillStyle="#fff";ctx.fillText(t,x,y)}
function drawFx(e,now,scale){
  const age=(now-e.start)*(state?.speed||1),[x,y]=project(e.x,e.z),[px,py]=project(e.actorX,e.actorZ);
  if(e.skill==="firebolt"||e.skill==="coldbolt"){
    if(age>.45)return;
    const i=lookup(e.skill,()=>picture("/effects/"+(e.skill==="firebolt"?"bolt_fire":"bolt_icearrow")+".png"));
    if(!i)return;let t=age/.45,k=1-t*t;ctx.save();ctx.translate(x+e.side*70*scale*k,y-(640*k+30)*scale);
    ctx.rotate(Math.atan2(-e.side*70,640));ctx.globalAlpha=Math.min(1,(1-t)/.08);ctx.drawImage(i,-i.width*.275*scale,-i.height*.275*scale,i.width*.55*scale,i.height*.55*scale);ctx.restore();return;
  }
  const str={lightning:"lightning",mammonite:"maemor",envenom:"invenom",double_strafe:"arrowshot"};
  if(str[e.skill]){const sheet=lookup("fx"+str[e.skill],()=>asset(str[e.skill],0,"effects"));drawStr(ctx,sheet,age-(e.skill==="lightning"?.45:0),x,y,scale*.8)}
  if(age>.29)return;
  const frac=Math.min(1,age/.19);ctx.save();ctx.lineWidth=2.5;ctx.strokeStyle=({soul_strike:"#dfadff",heal:"#c2ff98",lightning:"#c4e7ff",envenom:"#ce7df8"})[e.skill]||"#ffe8a8";
  if(["double_strafe","shuriken","triple_action","soul_strike","attack"].includes(e.skill)){ctx.beginPath();ctx.moveTo(px+(x-px)*Math.max(0,frac-.16),py-30+(y-py)*Math.max(0,frac-.16));ctx.lineTo(px+(x-px)*frac,py-30+(y-py)*frac);ctx.stroke()}
  else if(!str[e.skill]){ctx.beginPath();ctx.arc(x,y-14,6+age*55,-.9,3.5);ctx.stroke()}ctx.restore();
}
function draw(nowMs){
  if(!active)return;
  const dt=prev?Math.min(.08,(nowMs-prev)/1000):.016;prev=nowMs;clock+=dt*1000;
  const v=intent();moving=Math.hypot(v.x,v.z)>.05;heading=direction(v.x,v.z,heading);
  const oldX=pos.x,oldZ=pos.z;
  if(state){const f=1-Math.exp(-dt*19);pos.x+=(state.x-pos.x)*f;pos.z+=(state.z-pos.z)*f}
  else if(!document.querySelector("#panel").open){
    if(open(pos.x+v.x*dt*6,pos.z))pos.x+=v.x*dt*6;
    if(open(pos.x,pos.z+v.z*dt*6))pos.z+=v.z*dt*6;
  }
  const y=floor(pos.x,pos.z);camera.position.set(pos.x,y+41,pos.z+33);camera.lookAt(pos.x,y+1,pos.z);camera.updateMatrixWorld();
  if(nowMs-drawAt>30||Math.abs(oldX-pos.x)+Math.abs(oldZ-pos.z)>.01){renderer.render(scene,camera);drawAt=nowMs}
  ctx.clearRect(0,0,overlay.width,overlay.height);
  const scale=Math.min(1.38,Math.max(.65,overlay.height/(camera.top*2)/22));
  let objects=[{x:pos.x,z:pos.z,sprite:hero,dir:heading,action:attackAt>nowMs/1000?4:moving?1:0,name:player.name}];
  if(!state){for(const n of npcs)objects.push({...n,sprite:mobArt(n.kind),dir:0,action:0})}
  else{
    const ids=new Set();for(const m of state.mobs){ids.add(m.id);const prevMob=tracked.get(m.id)||{x:m.x,z:m.z,dir:0};
      const dx=m.x-prevMob.x,dz=m.z-prevMob.z;prevMob.dir=direction(dx,dz,prevMob.dir);
      prevMob.x+=dx*Math.min(1,dt*14);prevMob.z+=dz*Math.min(1,dt*14);tracked.set(m.id,prevMob);
      objects.push({...prevMob,sprite:mobArt(m.kind),action:1,name:m.boss?m.kind:"",hp:m.hp/m.maxHp})}
    for(const id of tracked.keys())if(!ids.has(id))tracked.delete(id);
    for(const gem of state.gems){const [x,y]=project(gem[0],gem[1],.15);ctx.fillStyle="#54bffd";ctx.beginPath();ctx.moveTo(x,y-5);ctx.lineTo(x+4,y);ctx.lineTo(x,y+5);ctx.lineTo(x-4,y);ctx.fill()}
  }
  objects.sort((a,b)=>a.z-b.z);
  for(const o of objects){const [x,y]=project(o.x,o.z);if(x<-140||x>overlay.width+140||y<-90||y>overlay.height+120)continue;
    ctx.fillStyle="#302c3645";ctx.beginPath();ctx.ellipse(x,y,11*scale,4*scale,0,0,Math.PI*2);ctx.fill();
    drawSprite(ctx,o.sprite,x,y,scale,o.action,o.dir,clock);if(o.name)drawText(o.name,x,y+15);
    if(o.hp!==undefined&&o.hp<1){ctx.fillStyle="#302932";ctx.fillRect(x-14,y+2,28,3);ctx.fillStyle="#dc7a75";ctx.fillRect(x-14,y+2,28*Math.max(0,o.hp),3)}}
  fx=fx.filter(e=>(nowMs/1000-e.start)*(state?.speed||1)<2.2);for(const e of fx)drawFx(e,nowMs/1000,scale);
  frameId=requestAnimationFrame(draw);
}
addEventListener("keydown",e=>{if(!active||document.querySelector("#panel").open)return;const k=e.key.toLowerCase();if(["arrowup","arrowdown","arrowleft","arrowright"," "].includes(k))e.preventDefault();keys.add(k);
  if(e.repeat)return;if(k==="c")callback("inventory");if(k==="escape")callback("menu");if(k==="e"&&!state){const n=npcs.find(n=>Math.hypot(n.x-pos.x,n.z-pos.z)<5);if(n)callback(n.action)}});
addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));addEventListener("blur",pauseMove);
overlay.onpointerdown=e=>{
  if(!active)return;
  if(!state){for(const n of npcs){const [x,y]=project(n.x,n.z);if(Math.abs(x-e.clientX)<35&&Math.abs(y-25-e.clientY)<56){callback(n.action);return}}}
  if(e.pointerType==="mouse"){walkTo={x:pos.x+(e.clientX-overlay.width/2)*(camera.right-camera.left)/overlay.width,z:pos.z+(e.clientY-overlay.height/2)*(camera.top-camera.bottom)/overlay.height/.78};return}
  overlay.setPointerCapture(e.pointerId);stick={id:e.pointerId,ox:e.clientX,oy:e.clientY,x:0,z:0};const el=document.querySelector("#stick");el.hidden=false;el.style.left=(e.clientX-45)+"px";el.style.top=(e.clientY-45)+"px";
};
overlay.onpointermove=e=>{if(stick?.id!==e.pointerId)return;const x=e.clientX-stick.ox,z=e.clientY-stick.oy,n=Math.max(35,Math.hypot(x,z));stick.x=x/n;stick.z=z/n;document.querySelector("#stick i").style.transform="translate("+stick.x*27+"px,"+stick.z*27+"px)"};
overlay.onpointerup=overlay.onpointercancel=()=>{if(stick)pauseMove()};
