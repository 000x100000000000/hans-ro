// Real browser save builder + HTTP/PostgreSQL, with synthetic response loss only.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {chromium}=require('../var/qa/node_modules/playwright');
const root=path.resolve(__dirname,'..');
const url=process.env.COFFEE_UI_URL;
assert.ok(url&&process.env.COFFEE_ISOLATED_TEST==='1','Disposable deployment required');

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const context=await browser.newContext({locale:'zh-TW',viewport:{width:1280,height:960}});
    const page=await context.newPage(),dialogs=[],errors=[],requests=[],network=[];
    page.on('response',r=>{if(r.status()>=400)network.push({path:new URL(r.url()).pathname,status:r.status()})});
    page.on('requestfailed',r=>network.push({path:new URL(r.url()).pathname,error:r.failure()?.errorText}));
    page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss()});
    page.on('pageerror',e=>errors.push(e.message));
    // Export existing functions solely to drive their genuine builder/response path.
    await page.route('**/build/main-BhDiOjbR.js',route=>route.fulfill({contentType:'text/javascript',body:
      fs.readFileSync(path.join(root,'client/build/main-BhDiOjbR.js'),'utf8')+
      '\nexport const saveRetryQA={read:Wc,write:Fu,save:Ys,refresh:ml,logout:Zo,apply:Qo,account:()=>se.id,pending:()=>typeof localSaveRetry!=="undefined"&&!!localSaveRetry,meta:()=>Wt(se.id),token:()=>se.token};\n'}));
    const name='saveqa'+crypto.randomBytes(4).toString('hex'),password=crypto.randomBytes(16).toString('hex');
    const fixture=JSON.parse(fs.readFileSync(path.join(root,'var/starter-projections.json'),'utf8'))[0].after;
    const registered=await page.request.post(new URL('/api/register',url).href,{data:{name,password,doc:fixture}});
    assert.equal(registered.status(),200);
    await page.goto(url);await page.getByRole('button',{name:'我已有帳號',exact:true}).click();
    await page.locator('#sp-login [name=username]').fill(name);await page.locator('#sp-login [name=password]').fill(password);
    const login=page.waitForResponse(r=>r.url().endsWith('/api/login')&&r.request().method()==='POST');
    await page.locator('#sp-login button[type=submit]').click();assert.equal((await login).status(),200);
    await page.evaluate(async()=>{window.saveQA=(await import('/build/main-BhDiOjbR.js')).saveRetryQA});
    await page.waitForFunction(()=>saveQA.meta().sent.length>0,{},{timeout:15000});
    const state=async()=>page.evaluate(async()=>{const r=await fetch('/api/save',{headers:{'x-session':saveQA.token()}});return r.json()});
    const change=async value=>page.evaluate(value=>{const doc=saveQA.read();doc['run.v1.save-retry-qa']=JSON.stringify({value});saveQA.write(doc)},value);
    const save=()=>page.evaluate(()=>saveQA.save());
    const initial=await state();
    let fault='after-commit';
    await page.route('**/api/save',async route=>{
      if(route.request().method()!=='PUT')return route.continue();
      requests.push(route.request().postDataJSON());
      if(fault==='before-send'){fault=null;return route.abort('failed')}
      if(fault==='server-error'){fault=null;return route.fulfill({status:503,json:{error:'server'}})}
      if(fault==='after-commit'){
        fault=null;const response=await route.fetch();assert.equal(response.status(),200);
        return route.abort('failed');
      }
      return route.continue();
    });
    await change('first');await save();
    const committed=await state();assert.equal(committed.rev,initial.rev+1);
    await change('second');await save();
    assert.equal(requests.length,3,'Retry must confirm the old write and flush edits before the awaiting caller proceeds');
    assert.deepEqual(requests[1],requests[0],'Unknown-result save must replay the identical write, including wid and payload');
    assert.equal(dialogs.length,0,'Own acknowledged write was misreported as another device');
    assert.equal(requests[2].rev,committed.rev,'Receipt replay must not commit twice');
    await save();
    const newest=await state();
    assert.equal(JSON.parse(newest.doc['run.v1.save-retry-qa']).value,'second','Edits made during retry must still save afterwards');
    assert.equal(newest.rev,committed.rev+1);
    console.log('PASS: lost committed response, exact intent replay, single commit, subsequent edit');
    for(const kind of ['before-send','server-error']){
      const before=await state(),start=requests.length;
      fault=kind;await change(kind);await save();
      assert.equal((await state()).rev,before.rev,'Rejected/unsent attempt must not commit');
      await save();
      assert.deepEqual(requests[start+1],requests[start],kind+' must retain the original intent');
      assert.equal((await state()).rev,before.rev+1);
    }
    // Long outages must not rotate IDs even after the old eight-write window.
    let start=requests.length;await change('long-outage');
    for(let i=0;i<9;i++){fault='before-send';await save()}
    await save();
    assert.equal(requests.length,start+10);
    for(const request of requests.slice(start))assert.deepEqual(request,requests[start]);
    // Full documents, keepalive calls, and overlapping requests use the same path.
    await page.evaluate(()=>{const doc=saveQA.read(),chars=JSON.parse(doc['characters.v1']);chars[0].slot=1;doc['characters.v1']=JSON.stringify(chars);saveQA.write(doc)});
    start=requests.length;fault='after-commit';await page.evaluate(()=>saveQA.save(true));await page.evaluate(()=>saveQA.save(true));
    assert.ok(requests[start].doc);assert.deepEqual(requests[start+1],requests[start]);
    const beforeDelay=await state();let release,entered;
    const gate=new Promise(resolve=>release=resolve),reached=new Promise(resolve=>entered=resolve);
    await page.route('**/api/save',async route=>{
      if(route.request().method()!=='PUT')return route.fallback();
      entered();await gate;return route.fallback();
    });
    await change('delayed');const delayed=save();await reached;
    await change('during-delay');const overlapping=save();release();await Promise.all([delayed,overlapping]);
    assert.equal((await state()).rev,beforeDelay.rev+1);
    await page.unroute('**/api/save');
    // Restore the same original observer/fault route after the temporary delay.
    await page.route('**/api/save',async route=>{
      if(route.request().method()!=='PUT')return route.continue();
      requests.push(route.request().postDataJSON());
      if(fault==='after-commit'){fault=null;const r=await route.fetch();assert.equal(r.status(),200);return route.abort('failed')}
      return route.continue();
    });
    await save();assert.equal(JSON.parse((await state()).doc['run.v1.save-retry-qa']).value,'during-delay');
    // Refresh must confirm pending delivery before comparing server revisions.
    fault='after-commit';await change('refresh-first');await save();await change('refresh-second');
    await page.evaluate(()=>saveQA.refresh());
    assert.equal(await page.evaluate(()=>JSON.parse(saveQA.read()['run.v1.save-retry-qa']).value),'refresh-second');
    await save();
    assert.equal(dialogs.length,0);
    console.log('PASS: unsent/503 retries, ten identical attempts, doc/keepalive, delayed overlap, refresh with pending edits');
    // A definitive validation rejection is not retained as an unknown outcome.
    const clean=await state();
    await page.evaluate(()=>{const doc=saveQA.read(),a=JSON.parse(doc['account.v1']);a.kafra+=1;doc['account.v1']=JSON.stringify(a);saveQA.write(doc)});
    await save();assert.equal(await page.evaluate(()=>saveQA.pending()),false);
    assert.equal((await state()).rev,clean.rev);
    await page.evaluate(doc=>saveQA.write(doc),clean.doc);
    // A newer authoritative projection must not be rolled back by an old receipt.
    fault='after-commit';await change('old-receipt');await save();
    const remote=await page.request.post(new URL('/api/login',url).href,{data:{name,password}});
    const other=await remote.json();assert.equal(remote.status(),200);
    const remoteWrite=async value=>{
      const current=await state();const doc={...current.doc,'run.v1.save-retry-qa':JSON.stringify({value})};
      const response=await page.request.put(new URL('/api/save',url).href,{headers:{'x-session':other.token},data:{rev:current.rev,doc,wid:'external-'+crypto.randomBytes(8).toString('hex')}});
      assert.equal(response.status(),200);return {...await response.json(),doc};
    };
    const newer=await remoteWrite('newer-projection');
    await page.evaluate(s=>saveQA.apply(saveQA.account(),s.rev,s.doc),newer);await save();
    assert.equal(await page.evaluate(()=>saveQA.meta().rev),newer.rev);
    assert.equal(await page.evaluate(()=>JSON.parse(saveQA.read()['run.v1.save-retry-qa']).value),'newer-projection');
    // Genuine other-session writes still reject the stale local projection.
    await remoteWrite('other-session');await change('stale-local');
    const reloaded=page.waitForEvent('load');await save();await reloaded;
    assert.equal(dialogs.length,1,'Real conflicts must still notify and reload');
    assert.ok(dialogs[0].includes('另一台裝置'));
    await page.evaluate(async()=>{window.saveQA=(await import('/build/main-BhDiOjbR.js')).saveRetryQA});
    await page.waitForFunction(()=>saveQA.read()['run.v1.save-retry-qa']&&JSON.parse(saveQA.read()['run.v1.save-retry-qa']).value==='other-session');
    assert.equal(JSON.parse((await state()).doc['run.v1.save-retry-qa']).value,'other-session');
    // Logging out clears an unconfirmed closure before another login can save.
    fault='after-commit';await change('before-logout');await save();
    assert.equal(await page.evaluate(()=>saveQA.pending()),true);
    await page.evaluate(()=>saveQA.logout());
    assert.equal(await page.evaluate(()=>saveQA.pending()),false);
    await page.reload();await page.getByRole('button',{name:'我已有帳號',exact:true}).click();
    await page.locator('#sp-login [name=username]').fill(name);await page.locator('#sp-login [name=password]').fill(password);
    await page.locator('#sp-login button[type=submit]').click();
    await page.evaluate(async()=>{window.saveQA=(await import('/build/main-BhDiOjbR.js')).saveRetryQA});
    await page.waitForFunction(()=>{try{return JSON.parse(saveQA.read()['run.v1.save-retry-qa']).value==='before-logout'}catch{return false}});
    await change('after-login');await save();
    assert.equal(JSON.parse((await state()).doc['run.v1.save-retry-qa']).value,'after-login');
    assert.equal(errors.length,0);
    await page.screenshot({path:path.join(root,'var/save-retry-ui.png')});
    console.log('PASS: explicit rejection, monotonic projection, genuine conflict, logout/login recovery; actual browser + PostgreSQL');
    await context.close();
  }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exit(1)});
