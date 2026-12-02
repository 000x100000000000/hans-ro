(async()=>{
  if(location.protocol!=='https:'||!['www.ro-survivors.com','ro-survivors.com'].includes(location.hostname)){
    alert('請先開啟 RO Survivors 官網並登入，再按「匯出咖啡 RO 角色」書籤。');return;
  }
  if(window.__coffeeExporting)return;
  window.__coffeeExporting=true;
  try{
    const session=JSON.parse(localStorage.getItem('ro-survivors-session')||'null');
    if(!session||session.guest||typeof session.token!=='string')throw Error('請先在官網登入自己的帳號，再執行匯出。');
    const response=await fetch('/api/save',{headers:{'x-session':session.token},cache:'no-store'});
    if(!response.ok)throw Error(response.status===401?'登入已失效，請重新登入官網。':`官網拒絕讀取存檔（${response.status}）。請確認官網仍可遊玩；此次沒有產生存檔。`);
    const data=await response.json();
    if(!data.doc||typeof data.doc['characters.v1']!=='string'||typeof data.doc['account.v1']!=='string')throw Error('官網回覆未包含完整角色資料，未產生存檔。');
    const chars=JSON.parse(data.doc['characters.v1']);if(!Array.isArray(chars))throw Error('角色格式異常。');
    const bytes=new TextEncoder().encode(JSON.stringify(data.doc));
    const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
    const version=(document.body.innerText.match(/[a-f0-9]{9}(?![a-f0-9])/i)||[])[0]||'unknown';
    const archive={format:'coffee-ro-save',version:1,name:data.name||session.name||'',exportedAt:new Date().toISOString(),source:{origin:location.origin,build:version},sha256:hash,doc:data.doc};
    const blob=new Blob([JSON.stringify(archive,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='coffee-ro-'+String(archive.name).replace(/[^\w-]/g,'_')+'-'+new Date().toISOString().slice(0,10)+'.json';
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
    alert(`已送出 ${chars.length} 隻角色的存檔下載。\n請確認瀏覽器下載完成，再回本機「角色搬家工具」選檔匯入。\n檔案不含登入密碼與登入憑證。`);
  }catch(error){alert('匯出失敗：'+(error instanceof Error?error.message:'無法取得存檔，請重試。'));}
  finally{window.__coffeeExporting=false;}
})();
