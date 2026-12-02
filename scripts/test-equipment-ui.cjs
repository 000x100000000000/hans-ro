// Real browser equipment button regression. Credentials are supplied through env only.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('../var/qa/node_modules/playwright');

(async()=>{
  const url=process.env.COFFEE_UI_URL;
  const name=process.env.COFFEE_UI_NAME,password=process.env.COFFEE_UI_PASSWORD;
  assert.ok(url&&name&&password,'Set COFFEE_UI_URL, COFFEE_UI_NAME, COFFEE_UI_PASSWORD');
  const slot=process.env.COFFEE_UI_SLOT||'weapon';
  assert.ok(['weapon','shield','head_top','head_mid','head_low','armor','garment','shoes','acc1','acc2'].includes(slot));
  const artifactPrefix=process.env.COFFEE_UI_ARTIFACT_PREFIX||'equipment';
  assert.match(artifactPrefix,/^[A-Za-z0-9_-]+$/);
  const root=path.resolve(__dirname,'..');fs.mkdirSync(path.join(root,'var'),{recursive:true});
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1480,height:1250},locale:'zh-TW'});
    await page.addLocatorHandler(page.getByRole('button',{name:'現在不要',exact:true}),async button=>button.click());
    const errors=[],api=[];let token;
    page.on('pageerror',error=>errors.push(error.stack));
    page.on('response',async response=>{
      if(!response.url().includes('/api/'))return;
      let error;try{const data=await response.json();error=data.error;if(response.url().endsWith('/api/login')&&response.ok())token=data.token}catch{}
      api.push({path:new URL(response.url()).pathname,method:response.request().method(),status:response.status(),error});
    });
    await page.goto(url);await page.waitForTimeout(700);
    const existing=page.getByRole('button',{name:'我已有帳號',exact:true});
    if(await existing.isVisible())await existing.click();
    await page.locator('#sp-login [name=username]').fill(name);
    await page.locator('#sp-login [name=password]').fill(password);
    await page.locator('#sp-login button[type=submit]').click();
    await page.waitForFunction(()=>{const b=document.getElementById('sp-play');return b&&!b.disabled&&!b.textContent.includes('載入')},{},{timeout:45000}).catch(async error=>{
      console.log('BOOT_FAILURE',JSON.stringify({errors,api,text:(await page.locator('body').innerText()).slice(-1200)}));
      await page.screenshot({path:path.join(root,'var',artifactPrefix+'-ui-boot-failure.png')});throw error;
    });
    await page.locator('#sp-play').click();
    await page.getByRole('button',{name:'開始遊戲',exact:true}).click();
    await page.getByRole('button',{name:'角色 C',exact:true}).waitFor();
    const later=page.getByRole('button',{name:'現在不要',exact:true});
    if(await later.isVisible())await later.click();
    await page.getByRole('button',{name:'角色 C',exact:true}).click();
    await page.locator('#charpanel').waitFor({state:'visible'});
    await page.locator(`#charpanel [data-slot="${slot}"]`).click();
    await page.screenshot({path:path.join(root,'var',artifactPrefix+'-before-click.png')});
    const before=await page.locator(`#charpanel [data-slot="${slot}"]`).innerText();
    const equip=page.locator('#cp-eq-list button').filter({hasText:'裝備'}).first();
    const uid=await equip.evaluate(e=>e.closest('.cand').dataset.uid);
    const getSave=async()=>{const r=await page.request.get(new URL('/api/save',url).href,{headers:{'x-session':token}});assert.equal(r.status(),200);return r.json()};
    const original=await getSave();
    const originalItem=JSON.parse(original.doc['account.v1']).inventory.find(item=>item.uid===uid);
    const waitSave=()=>page.waitForResponse(r=>r.url().endsWith('/api/save')&&r.request().method()==='PUT',{timeout:12000}).catch(async()=>{
      console.log('SAVE_FAILURE',JSON.stringify({errors,api,current:await page.locator('#cp-eq-current').innerText()}));
      await page.screenshot({path:path.join(root,'var',artifactPrefix+'-save-failure.png')});return null;
    });
    let saved=waitSave();await equip.click();
    const keepCards=page.getByRole('button',{name:'保留',exact:true});if(await keepCards.isVisible())await keepCards.click();
    const first=await saved;assert.ok(first,'Equipment change was not sent');const firstBody=await first.json();
    assert.equal(first.status(),200,JSON.stringify({status:first.status(),error:firstBody.error}));
    const after=await page.locator(`#charpanel [data-slot="${slot}"]`).innerText();
    await page.screenshot({path:path.join(root,'var',artifactPrefix+'-after-click.png')});
    console.log('BUTTON_RESULT',JSON.stringify({slot,before,after,errors,api}));
    assert.equal(errors.length,0,'Equipment click raised a browser exception');
    assert.notEqual(after,before,'Equipment button did not change the selected slot');
    let state=await getSave();
    assert.ok(JSON.parse(state.doc['characters.v1']).some(c=>c.equipped[slot]===uid),'Equipment not persisted');
    saved=waitSave();await page.locator('#cp-unequip').click();
    console.log('AFTER_UNEQUIP_CLICK',await page.locator(`#charpanel [data-slot="${slot}"]`).innerText());
    const unequipReply=await saved;assert.ok(unequipReply,'Unequip change was not sent');assert.equal(unequipReply.status(),200);
    state=await getSave();assert.ok(!JSON.parse(state.doc['characters.v1']).some(c=>c.equipped[slot]===uid));
    saved=waitSave();
    await page.locator('#cp-eq-list .cand').evaluateAll((es,chosen)=>es.find(e=>e.dataset.uid===chosen)?.setAttribute('data-qa-target','true'),uid);
    await page.locator('#cp-eq-list .cand[data-qa-target="true"]').dblclick();assert.equal((await saved).status(),200);
    state=await getSave();assert.ok(JSON.parse(state.doc['characters.v1']).some(c=>c.equipped[slot]===uid));
    const afterItem=JSON.parse(state.doc['account.v1']).inventory.find(item=>item.uid===uid);
    delete originalItem.isNew;delete afterItem.isNew;assert.deepEqual(afterItem,originalItem,'Item properties changed');
    await page.screenshot({path:path.join(root,'var',artifactPrefix+'-after-reequip.png')});
    const relog=await browser.newPage({locale:'zh-TW'});await relog.goto(url);await relog.waitForTimeout(700);
    const oldAccount=relog.getByRole('button',{name:'我已有帳號',exact:true});if(await oldAccount.isVisible())await oldAccount.click();
    await relog.locator('#sp-login [name=username]').fill(name);await relog.locator('#sp-login [name=password]').fill(password);
    const loginReply=relog.waitForResponse(r=>r.url().endsWith('/api/login')&&r.request().method()==='POST');
    await relog.locator('#sp-login button[type=submit]').click();const login=await loginReply;assert.equal(login.status(),200);
    assert.ok(JSON.parse((await login.json()).doc['characters.v1']).some(c=>c.equipped[slot]===uid));
    await relog.close();assert.equal(errors.length,0);
    console.log('PASS: actual equip button, PUT save, unequip, double-click re-equip, preserved item attributes and fresh-browser login');
  }finally{await browser.close()}
})().catch(error=>{console.error(error.stack);process.exit(1)});
