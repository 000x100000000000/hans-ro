"""Apply explicit loopback-only deployment adaptations to the preserved build."""
from pathlib import Path
import re

ROOT=Path(__file__).resolve().parents[1]
client=ROOT/'client'
main=client/'build/main-BhDiOjbR.js'
source=(ROOT/'reference/main.js').read_text('utf8')
old='function Yc(){return ly===null&&(ly=o_.includes(i_(location.hostname))),ly}'
assert source.count(old)==1
source=source.replace(old,'function Yc(){return ["127.0.0.1","localhost","[::1]"].includes(location.hostname)||o_.includes(i_(location.hostname))}')
def patch_once(old,new):
    global source
    assert source.count(old)==1,old[:100]
    source=source.replace(old,new)
patch_once('function qI(a){const e=', 'function qI(a){a={...a};localActivateSecond(a);const e=')
patch_once('function io(a){const e=', 'function io(a){if((a.stagesCleared??[]).includes("prt_castle"))localActivateSecond(a);const e=')
patch_once('c=!s.jobLvMin||a.jobLevel>=s.jobLvMin', 'c=!s.jobLvMin||a.jobLevel>=s.jobLvMin||(s.id==="prt_castle"&&Ie(a.job).rank===2)')
patch_once('h=!!s.storyOnly&&(!!a.promotion||', 'h=!!s.storyOnly&&(!!localSecondJobId(a)||')
patch_once('a.flatMap(s=>s.promotion?[s.promotion]:[])', 'a.flatMap(s=>localSecondJobId(s)?[localSecondJobId(s)]:[])')
patch_once('a.filter(s=>s.record.runs>0).map(s=>s.job)', 'a.filter(s=>s.record.runs>0).map(s=>Ie(s.job).base??s.job)')
patch_once('...a.map(s=>s.jobLevel)', '...a.map(s=>Math.max(s.jobLevel,s.localSecondJob?.baseJobLevel??0))')
patch_once('jobLevelsGained:a.jobLevel-r', 'jobLevelsGained:Math.max(0,a.jobLevel-r)')
patch_once('talentPoints:rk(a.jobLevel)-rk(r)', 'talentPoints:Math.max(0,rk(a.jobLevel)-rk(r))')
patch_once('return t!=null&&t.promotion?Ta(Ie(t.promotion),t.look.gender):null', 'const job=t?.promotion??(this.g.classDef.rank===2?this.g.classDef.id:null);return job?Ta(Ie(job),t.look.gender):null')
patch_once('if(t.reward&&!a.promotion&&', 'if(t.reward&&!localSecondJobId(a)&&')
# GETs and transaction receipts can finish out of order just like save replies.
patch_once('function Qo(a,e,t){return(se==null?void 0:se.id)!==a?!1:',
           'function Qo(a,e,t){return(se==null?void 0:se.id)!==a||!Number.isSafeInteger(e)||e<0||e<Wt(a).rev?!1:')
patch_once('if(y.status===409&&(wd=[]),y.status===409){',
           'if(y.status===409&&(wd=[]),y.status===409){console.warn("coffee-save-conflict",{version:"save-order-2",code:y.code,wid:f.wid,baseRev:f.rev,localRev:Wt(t.id).rev,serverRev:y.body.rev});')
# Keep the entire original save intent when delivery has an unknown result.
# Replaying the existing receipt is safe; a new wid with its old revision is not.
patch_once('let vd=null,Xw=!1,wd=[];', 'let vd=null,Xw=!1,wd=[],localSaveRetry=null;')
patch_once('if(ka!=null&&ka.ended&&!a||e&&Date.now()<$y)return Promise.resolve();const t=se,s=Wc()',
           'if(ka!=null&&ka.ended&&!a||e&&Date.now()<$y)return Promise.resolve();if(localSaveRetry){const account=se;return localSaveRetry().then(reply=>{if(reply&&se===account&&!localSaveRetry)return Ys(a,e)})}const t=se,s=Wc()')
patch_once('return vd=et("PUT","save",f,a&&g).then(y=>{var v;if(se!==t)return;',
           'const localSend=()=>vd=et("PUT","save",f,a&&g).then(y=>{var v;if(se!==t)return;localSaveRetry=null;if(y.rev<Wt(t.id).rev)return y;')
patch_once('y.doc&&Qo(t.id,y.rev,y.doc)}).catch(y=>', 'y.doc&&Qo(t.id,y.rev,y.doc);return y}).catch(y=>')
patch_once('}).catch(y=>{if(se===t&&(!(y instanceof Ot)||y.status>=500)',
           '}).catch(y=>{if(se===t&&y instanceof Ot&&y.status<500)localSaveRetry=null;if(se===t&&(!(y instanceof Ot)||y.status>=500)')
patch_once('}).finally(()=>vd=null),vd}', '}).finally(()=>vd=null);localSaveRetry=localSend;return localSend()}')
patch_once('function pf(a){', 'function pf(a){localSaveRetry=null;')
patch_once('function Zo(){', 'function Zo(){localSaveRetry=null;')
patch_once('function q3(a,e){const t=St[e],s=[];',
           'function q3(a,e){const offered=localStoryRewards(a,e);if(offered!==null)return offered;const t=St[e],s=[];')
patch_once('rev:y.rev,sent:n,claim:', 'rev:y.rev,sent:localStorySent(s,y),claim:')
patch_once('if(n===o.sent)return o.claim&&Ua(t.id,{...o,claim:void 0}),Promise.resolve();',
           'if(n===o.sent&&!o.claim)return Promise.resolve();')
patch_once('g.onclick=()=>{const y=g.dataset.acc;if(Ho()<Wn||!N_(y))return;Lw(-Wn),H.ui("ef_coin",.5);',
           'g.onclick=async()=>{const y=g.dataset.acc;if(en()){g.disabled=true;try{await an({op:"petAccessory",pet:y})}catch(error){t=Fn(error.message);r();return}}else{if(Ho()<Wn||!N_(y))return;Lw(-Wn)}H.ui("ef_coin",.5);')
patch_once('if(s instanceof Ot&&s.status<500&&s.status!==429)return nh(a.key),mB',
           'if(s instanceof Ot&&s.status<500&&s.status!==429){const code=["clock","kills","bad","run","session","intent","authority"].includes(s.code)?s.code:"rejected";console.warn("coffee-loot-rejected",{version:"loot-summons-1",code});return nh(a.key),{...mB,localError:code}}')
patch_once('function u4(a){var n;const e=document.getElementById("go-server-loot");if(!e)return;',
           'function u4(a){var n;const e=document.getElementById("go-server-loot");if(!e)return;if(a?.localError){e.textContent="戰利品結算未完成（"+a.localError+"）。請保留此錯誤代碼並更新遊戲。";return;}')
patch_once('async function ml(){if(!se)return;const a=se,e=await et("GET","save");',
           'async function ml(){if(!se)return;if(localSaveRetry){await Ys(!0);if(localSaveRetry)return;}const a=se,e=await et("GET","save");')
# The tower is deferred, but eligibility still recognizes an actual second job.
patch_once('function Au(a){return!!a.promotion}', 'function Au(a){return!!a.promotion||(Ie(a.job).rank??1)>=2}')
patch_once('()=>{var he;Y&&Lw(-Y);for(const ce of Object.keys(t.talents))((he=It[ce])==null?void 0:he.job)===t.job&&delete t.talents[ce];delete t.spec,n(),Oh={reset:_},H.ui("ef_blessing",.3),Ja()}',
           'async()=>{try{await localResetSpecialization(t);n(),Oh={reset:_},H.ui("ef_blessing",.3),Ja()}catch(error){Re(P,Zs(error),[{label:d("Cerrar")}])}}')
source+='\n'+(ROOT/'scripts/second-jobs.js').read_text('utf8')
source+='\n'+(ROOT/'scripts/story-save.js').read_text('utf8')
prefix='async function et(a,e,t,s=!1){if(!Yc())throw new Error("host");'
assert source.count(prefix)==1
source=source.replace(prefix,prefix+'let localOperationKey=null;if((e==="op"||e.startsWith("endless/"))&&t&&!["loot","tick","runstate"].includes(t.op)&&["127.0.0.1","localhost"].includes(location.hostname)){const k="local-operation:"+e+":"+JSON.stringify(t);localOperationKey=k;let id=sessionStorage.getItem(k);if(!id){id=crypto.randomUUID();sessionStorage.setItem(k,id)}t={...t,wid:id};}')
reply='if(!o.ok)throw new Ot(o.status,i);return i}'
assert source.count(reply)==1
source=source.replace(reply,'if(localOperationKey&&(o.ok||o.status<500))sessionStorage.removeItem(localOperationKey);'+reply)
patch_once(prefix,prefix+'const localRequestAccount=se;if(e==="run"&&St[t?.stage]?.story)t={...t,storyProtocol:1};')
patch_once('if(!o.ok)throw new Ot(o.status,i);return i}',
           'if(!o.ok)throw new Ot(o.status,i);if(e==="run")localCaptureStoryOffer(localRequestAccount,t,i);return i}')
source+='\nexport const preservedRules={items:Ae,monsters:Xe,stages:St,story:We,prices:cb,weaponPrice:xl,drops:qi,cardDrops:og,petDrops:$n,qualities:Ue,gearCap:Nl(1)};export const preservationFunctions={refine:__.toString(),refineOre:db.toString(),dropRate:sy.toString(),quality:PE.toString(),affixes:wh.toString()};\n'
main.parent.mkdir(exist_ok=True)
main.write_text(source,'utf8')
start=source.rindex('$V().catch(')
end=source.index(';export{',start)
native=(source[:start]+'Promise.resolve()'+source[end:]).replace('from"./','from"./client/build/')
native+='\n'+(ROOT/'scripts/native-api.js').read_text('utf8')
native=native.replace('this.world3d=new OE(this.map,document.getElementById("stage"))','this.world3d=new NativeWorld(this.map)')
native=native.replace('this.ambient=new LT(this.map),this.mapEffects=new hN(this.map)','this.ambient=new NativeWorld(this.map),this.mapEffects=new NativeWorld(this.map)')
native=native.replace('this.player=new Hu(t,s)','this.player=new NativeAvatar(t,s)')
native+='\n'+(ROOT/'scripts/native-simulation-api.js').read_text('utf8')
(ROOT/'native-engine.mjs').write_text(native,'utf8')
html=(ROOT/'reference/index.html').read_text('utf8')
html=re.sub(r'<link[^>]*href="https://fonts\.[^"]*"[^>]*>','',html)
html=html.replace('<title>','<meta name="local-build" content="9742f92f6"><title>')
(client/'index.html').write_text(html,'utf8')
(client/'status.json').write_text('{"state":"ok"}','utf8')
(client/'sw.js').write_text("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));",'utf8')
print('Prepared official build 9742f92f6 for loopback deployment')
