"""Local operator import, stdin only; account and replay receipt commit atomically."""
import hmac,json,re,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from standalone import connect,valid_doc,password_hash
from transfer_archive import parse_archive,digest,ArchiveError
from psycopg.types.json import Jsonb

def import_account(value):
    name=value.get('name');password=value.get('password');wid=value.get('wid')
    if not isinstance(name,str) or not re.fullmatch(r'\w{3,16}',name):raise ArchiveError('帳號須為 3–16 個字母、數字或底線。')
    archive,summary=parse_archive({'doc':value.get('doc')});doc=valid_doc(archive['doc'])
    legacy=wid is None and 'password_hash' in value
    if legacy:
        hashed=value['password_hash']
        if not isinstance(hashed,str) or not re.fullmatch('[0-9a-f]{32}:[0-9a-f]{128}',hashed):raise ArchiveError('密碼雜湊格式不合法。')
    else:
        if not isinstance(password,str) or not 8<=len(password)<=128:raise ArchiveError('密碼須為 8–128 個字元。')
        if not isinstance(wid,str) or not re.fullmatch('[a-zA-Z0-9_-]{8,80}',wid):raise ArchiveError('匯入操作識別資料不合法。')
        hashed=password_hash(password)
    intent=digest(doc)
    with connect() as con:
        inserted=con.execute('INSERT INTO localro.accounts(name,password_hash,doc) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING RETURNING *',(name,hashed,Jsonb(doc))).fetchone()
        if not inserted:
            existing=con.execute('SELECT * FROM localro.accounts WHERE lower(name)=lower(%s) FOR UPDATE',(name,)).fetchone()
            if legacy and existing['doc']==doc:return {'ok':True,'again':True,'name':existing['name'],'characters':summary['count'],'documents':summary['documents']}
            receipt=con.execute('SELECT value FROM localro.services WHERE account=%s AND key=%s',(existing['id'],'transfer:'+str(wid))).fetchone()
            if receipt:
                correct=hmac.compare_digest(existing['password_hash'],password_hash(password,existing['password_hash'].split(':')[0]))
                if receipt['value']['digest']!=intent or not correct:raise ArchiveError('同一匯入操作的內容已變更；未修改帳號。')
                return receipt['value']['reply']|{'again':True}
            raise ArchiveError('本機已有同名帳號，未覆蓋任何資料。請改用另一個本機帳號，或先登入既有帳號確認。')
        reply={'ok':True,'again':False,'name':name,'characters':summary['count'],'documents':summary['documents']}
        if not legacy:con.execute('INSERT INTO localro.services(account,key,value) VALUES(%s,%s,%s)',(inserted['id'],'transfer:'+wid,Jsonb({'digest':intent,'reply':reply})))
        return reply

if __name__=='__main__':
    try:print(json.dumps(import_account(json.load(sys.stdin)),ensure_ascii=False))
    except ArchiveError as e:print(json.dumps({'ok':False,'error':str(e)},ensure_ascii=False));sys.exit(2)
    except Exception:print(json.dumps({'ok':False,'error':'匯入未完成。請確認本機遊戲與資料庫已啟動，再以相同操作重試。'},ensure_ascii=False));sys.exit(1)
