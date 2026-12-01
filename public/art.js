const cache = new Map();
export async function picture(url) {
  if (!cache.has(url)) cache.set(url, new Promise((resolve,reject) => {
    const img=new Image(); img.onload=()=>resolve(img); img.onerror=()=>reject(new Error(url)); img.src=url;
  }));
  return cache.get(url);
}
const json = url => fetch(url).then(r=>{if(!r.ok)throw Error(url);return r.json()});
const sheets = new Map();
export function asset(name,color=0,folder="sprites") {
  const key=folder+"/"+name+"-"+color;
  if(!sheets.has(key)) sheets.set(key,Promise.all([json("/"+folder+"/"+name+".json"),picture("/"+folder+"/"+name+(color?"-c"+color:"")+".png")]).then(([data,img])=>({data,img})));
  return sheets.get(key);
}
export async function person(c) {
  const [body,head]=await Promise.all([asset(c.job+(c.sex==="f"?"_f":""),c.clothColor),asset("head_"+c.sex+"_"+c.hair,c.hairColor)]);
  return {body,head};
}
function pose(sheet,action,dir,time) {
  const a=sheet.data.actions[action*8+dir] || sheet.data.actions[dir] || sheet.data.actions[0];
  if(!a?.frames.length)return null;
  const frames=a.frames;
  return frames[Math.floor(time/Math.max(50,a.delay*25))%frames.length];
}
function layers(ctx,sheet,frame,ox=0,oy=0) {
  if(!frame)return;
  for(const [x,y,i,flip] of frame.layers) {
    const crop=sheet.data.frames[i]; if(!crop)continue;
    const [sx,sy,w,h]=crop;
    ctx.save();ctx.translate(ox+x,oy+y);if(flip)ctx.scale(-1,1);
    ctx.drawImage(sheet.img,sx,sy,w,h,-w/2,-h/2,w,h);ctx.restore();
  }
}
export function drawSprite(ctx,sprite,x,y,scale,action,dir,time) {
  if(!sprite)return;
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.imageSmoothingEnabled=false;
  if(sprite.body) {
    const b=pose(sprite.body,action,dir,time), h=pose(sprite.head,action,dir,time);
    layers(ctx,sprite.body,b);
    if(h && b) layers(ctx,sprite.head,h,(b.anchor?.[0]||0)-(h.anchor?.[0]||0),(b.anchor?.[1]||0)-(h.anchor?.[1]||0));
  } else layers(ctx,sprite,pose(sprite,action,dir,time));
  ctx.restore();
}
export async function portrait(canvas,c,dir=0,action=0) {
  const version=Symbol();canvas.token=version;const sprite=await person(c);
  if(canvas.token!==version || !canvas.isConnected)return;
  canvas.width=145;canvas.height=126;const ctx=canvas.getContext("2d");
  ctx.fillStyle="#62778d38";ctx.beginPath();ctx.ellipse(72,106,21,6,0,0,2*Math.PI);ctx.fill();
  drawSprite(ctx,sprite,72,108,1.16,action,dir,0);
}
export function direction(x,z,previous=0) {
  if(Math.abs(x)+Math.abs(z)<.001)return previous;
  return (Math.round(Math.atan2(-x,z)/(Math.PI/4))+8)%8;
}
export function drawStr(ctx,sheet,age,x,y,scale) {
  if(!sheet)return;
  const t=age*sheet.data.fps;
  for(const layer of sheet.data.layers) {
    let base=null,delta=null;
    for(const key of layer.keys) {
      if(key[0]>t)break;
      if(key[1]===0){base=key;delta=null}
      else if(base && key[0]===base[0])delta=key;
    }
    if(!base || (!delta && t-base[0]>=1))continue;
    const elapsed=t-base[0],v=i=>base[i]+(delta?.[i]||0)*elapsed;
    const next=delta?.[13]||0, speed=delta?.[14]||0;
    let frame=base[12];if(next===1)frame+=(delta[12]||0)*elapsed;
    if(next===2||next===3)frame+=speed*elapsed;
    if(next===4)frame-=speed*elapsed;
    const count=layer.tex.length;
    if(!count)continue;
    frame=next>=3?((frame%count)+count)%count:Math.max(0,Math.min(count-1,frame));
    const crop=sheet.data.textures[layer.tex[Math.floor(frame)]];if(!crop)continue;
    const left=v(4),right=v(5),top=v(8),bottom=v(11);
    ctx.save();ctx.translate(x+(v(2)-320+(left+right)/2)*scale,y+(v(3)-320+(top+bottom)/2)*scale);
    ctx.rotate(v(15)*Math.PI/180);ctx.globalAlpha=Math.max(0,Math.min(1,v(19)/255));
    ctx.globalCompositeOperation=base[20]===2?"lighter":"source-over";
    const w=(right-left)*scale,h=(bottom-top)*scale;
    ctx.drawImage(sheet.img,...crop,-w/2,-h/2,w,h);ctx.restore();
  }
}
