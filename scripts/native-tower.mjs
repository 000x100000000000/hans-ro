import './native-host.mjs';
import fs from 'node:fs/promises';
import readline from 'node:readline';
const engine=await import('../native-engine.mjs');
const root=new URL('../client/assets/',import.meta.url);
const manifest=JSON.parse(await fs.readFile(new URL('manifest.json',root),'utf8'));
const sheets={};
for(const [key,path] of Object.entries(manifest.sprites))sheets[key]=JSON.parse(await fs.readFile(new URL(path,root),'utf8'));
const base=new URL('maps/endless/',root),meta=JSON.parse(await fs.readFile(new URL('map.json',base),'utf8'));
const mask=await fs.readFile(new URL(meta.collision.file,base));
const map={...meta,walk:{w:meta.collision.w,h:meta.collision.h,mask:new Uint8Array(mask)},warps:meta.warps??[],fires:meta.fires??[],lights:meta.lights??[],name:'endless',ambient:null};
let game=null,info=null,moves=[],picks=[],clientChecks=[];
const finiteInt=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
const lines=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
for await(const line of lines){
  try {
    const b=JSON.parse(line);let reply;
    if(b.op==='start'){
      info=engine.nativeTowerInfo(b.doc,b.char);if(!info.eligible||!finiteInt(b.wave,1,info.max))throw Error('locked');
      game=engine.nativeTower(b.doc,b.char,b.seed,map,b.wave,sheets);reply={info};
    }else if(b.op==='in'){
      if(!game||!finiteInt(b.at,0,moves.length/2)||!Array.isArray(b.runs)||b.runs.length%3||b.runs.length>30000)throw Error('input');
      let offset=b.at*2;
      for(let i=0;i<b.runs.length;i+=3){const [x,y,n]=b.runs.slice(i,i+3);if(!finiteInt(x,-1024,1024)||!finiteInt(y,-1024,1024)||!finiteInt(n,1,50000))throw Error('input');
        for(let j=0;j<n;j++){if(offset<moves.length){if(moves[offset]!==x||moves[offset+1]!==y)throw Error('intent');}else moves.push(x,y);offset+=2;}
      }
      if(moves.length>2400000)throw Error('size');
      if(b.picks){if(!Array.isArray(b.picks)||b.picks.length%2||b.picks.length>10000)throw Error('pick');for(let i=0;i<b.picks.length;i++){if(!finiteInt(b.picks[i],0,i%2?10:1200000)||i<picks.length&&b.picks[i]!==picks[i])throw Error('pick');}if(b.picks.length<picks.length)throw Error('pick');picks=b.picks;}
      if(!finiteInt(b.from,0,clientChecks.length)||!Array.isArray(b.checks)||b.checks.length>10000)throw Error('check');
      for(let i=0;i<b.checks.length;i++){const at=b.from+i,value=b.checks[i];if(typeof value!=='string'||!/^[a-f0-9]{8}$/.test(value)||at<clientChecks.length&&clientChecks[at]!==value)throw Error('check');clientChecks[at]=value;}
      game.replayMoves=moves;game.endless.scripted=picks;
      const target=moves.length/2;
      while(game.moveTicks<target){const before=game.moveTicks;game.tick(1/60);if(before===game.moveTicks)throw Error('stalled');}
      for(let i=0;i<clientChecks.length;i++)if(game.checks[i]!==clientChecks[i])throw Error('desync');
      reply={ticks:game.moveTicks,checks:game.checks.length,claim:engine.nativeTowerClaim(game),state:game.state};
    }else if(b.op==='finish'){
      const claim=engine.nativeTowerClaim(game);
      if(Object.keys(claim).some(k=>claim[k]!==b.claim?.[k]))throw Error('claim');
      reply=engine.nativeTowerFinish(game,b.doc,b.char);
    }else if(b.op==='state')reply={ticks:game.moveTicks,checks:game.checks.length,claim:engine.nativeTowerClaim(game)};
    else throw Error('bad');
    process.stdout.write(JSON.stringify({ok:true,...reply})+'\n');
  }catch(e){process.stdout.write(JSON.stringify({ok:false,error:e.message?.slice(0,120)??'native'})+'\n');}
}
process.exit(0);
