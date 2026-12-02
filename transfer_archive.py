"""Read-only archive validation shared by the local transfer UI and DB importer."""
import hashlib,json,math,re
from pathlib import Path

MAX_BYTES=8*1024*1024
JOBS={'swordsman','mage','archer','acolyte','thief','merchant','taekwon','ninja','gunslinger','knight','crusader','wizard','sage','hunter','bard','priest','monk','assassin','rogue','blacksmith','alchemist','star_gladiator','soul_linker'}
class ArchiveError(ValueError):pass
def digest(doc):return hashlib.sha256(json.dumps(doc,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()

def bounded(value,depth=0):
    if depth>32:raise ArchiveError('存檔層數過深。')
    if isinstance(value,dict):
        if len(value)>10000:raise ArchiveError('存檔欄位過多。')
        for k,v in value.items():
            if not isinstance(k,str) or len(k)>200:raise ArchiveError('存檔欄位不合法。')
            bounded(v,depth+1)
    elif isinstance(value,list):
        if len(value)>20000:raise ArchiveError('存檔清單過長。')
        for v in value:bounded(v,depth+1)
    elif isinstance(value,str):
        if len(value)>4000000:raise ArchiveError('存檔文字過長。')
    elif isinstance(value,(int,float)):
        if not math.isfinite(value) or abs(value)>1e15:raise ArchiveError('存檔數值不合法。')
    elif value is not None:raise ArchiveError('存檔資料不合法。')

def parse_archive(value):
    if not isinstance(value,dict):raise ArchiveError('請選擇官網匯出的 JSON 存檔。')
    if value.get('format') not in (None,'coffee-ro-save') or value.get('version',1)!=1:raise ArchiveError('不支援此存檔格式版本。')
    doc=value.get('doc')
    if not isinstance(doc,dict) or not 2<=len(doc)<=300:raise ArchiveError('存檔缺少角色或帳號資料。')
    if len(json.dumps(doc,ensure_ascii=False).encode())>MAX_BYTES:raise ArchiveError('存檔超過 8 MB。')
    parsed={}
    for key,raw in doc.items():
        if not isinstance(key,str) or not re.fullmatch(r'[\w.-]{1,160}',key) or not isinstance(raw,str):raise ArchiveError('存檔欄位格式不正確。')
        try:parsed[key]=json.loads(raw)
        except (ValueError,RecursionError):raise ArchiveError('存檔包含無法讀取的資料。') from None
        bounded(parsed[key])
    chars=parsed.get('characters.v1');account=parsed.get('account.v1')
    if not isinstance(chars,list) or len(chars)>15 or not isinstance(account,dict):raise ArchiveError('角色或帳號格式不正確。')
    seen=set();summary=[]
    for c in chars:
        if not isinstance(c,dict) or not isinstance(c.get('id'),str) or not 1<=len(c['id'])<=160 or c['id'] in seen:raise ArchiveError('角色識別資料重複或遺失。')
        seen.add(c['id'])
        if c.get('job') not in JOBS or c.get('promotion') is not None and c['promotion'] not in JOBS:raise ArchiveError('存檔含有本機版本不支援的職業，請保留檔案並先更新本機版本。')
        if not isinstance(c.get('look'),dict) or not isinstance(c.get('equipped'),dict) or not isinstance(c.get('talents',{}),dict):raise ArchiveError('角色外觀、技能或裝備資料不完整。')
        if type(c.get('level')) is not int or not 1<=c['level']<=99 or type(c.get('jobLevel')) is not int or not 1<=c['jobLevel']<=70:raise ArchiveError('角色等級不合法。')
        if not isinstance(c.get('name'),str) or not 1<=len(c['name'])<=80:raise ArchiveError('角色名稱不合法。')
        summary.append({'name':c['name'],'job':c.get('promotion') or c['job'],'level':c['level'],'jobLevel':c['jobLevel']})
    inventory=account.get('inventory');cards=account.get('cards')
    if not isinstance(inventory,list) or not isinstance(cards,dict):raise ArchiveError('共用物品欄或卡片資料不完整。')
    known=json.loads((Path(__file__).parent/'client/rules.json').read_text('utf8'))['items'];uids=set()
    for item in inventory:
        if not isinstance(item,dict) or not isinstance(item.get('uid'),str) or item['uid'] in uids:raise ArchiveError('物品識別資料重複或遺失。')
        uids.add(item['uid'])
        if type(item.get('itemId')) is not int or str(item['itemId']) not in known:raise ArchiveError('存檔含有本機版本不支援的物品；請保留原檔並先更新本機版本。')
    if value.get('sha256'):
        raw=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode()
        if not isinstance(value['sha256'],str) or hashlib.sha256(raw).hexdigest()!=value['sha256']:raise ArchiveError('存檔校驗失敗，請重新從官網匯出，勿手動編輯檔案。')
    source=value.get('source',{})
    if not isinstance(source,dict):source={}
    archive={'format':'coffee-ro-save','version':1,'name':value.get('name') if isinstance(value.get('name'),str) else '', 'source':{k:source[k] for k in ('origin','build') if isinstance(source.get(k),str)},'exportedAt':value.get('exportedAt') if isinstance(value.get('exportedAt'),str) else None,'doc':doc}
    return archive,{'name':archive['name'],'characters':summary,'count':len(chars),'documents':len(doc),'items':len(inventory),'digest':digest(doc)}
