CREATE TABLE IF NOT EXISTS players (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL, password_hash text NOT NULL, created_at timestamptz DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS players_name ON players(lower(name));
CREATE TABLE IF NOT EXISTS sessions (
  token text PRIMARY KEY, player bigint NOT NULL REFERENCES players,
  expires timestamptz NOT NULL DEFAULT now() + interval '14 days'
);
CREATE TABLE IF NOT EXISTS characters (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, player bigint NOT NULL REFERENCES players,
  name text NOT NULL, sheet jsonb NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS character_name ON characters(lower(name));
CREATE TABLE IF NOT EXISTS expeditions (
  id uuid PRIMARY KEY, character_id bigint NOT NULL REFERENCES characters,
  state jsonb NOT NULL, result jsonb, seq integer NOT NULL DEFAULT 0, updated_at timestamptz DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_run ON expeditions(character_id) WHERE result IS NULL;

CREATE OR REPLACE FUNCTION coffee_call(action text, p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  uid bigint; cid bigint; rid uuid; c characters%ROWTYPE; r expeditions%ROWTYPE;
  value jsonb; final_sheet jsonb;
BEGIN
  IF action = 'health' THEN RETURN jsonb_build_object('database','PostgreSQL','version',current_setting('server_version')); END IF;
  IF action = 'find_login' THEN
    SELECT jsonb_build_object('id',id,'password_hash',password_hash) INTO value FROM players WHERE lower(name)=lower(p->>'name');
    RETURN coalesce(value,'null'::jsonb);
  END IF;
  IF action = 'register' THEN
    INSERT INTO players(name,password_hash) VALUES(p->>'name',p->>'password_hash') RETURNING id INTO uid;
  ELSIF action='login' THEN
    SELECT id INTO uid FROM players WHERE id=(p->>'uid')::bigint AND password_hash=p->>'password_hash';
    IF uid IS NULL THEN RETURN '{"error":"登入失敗","status":401}'; END IF;
  ELSE
    SELECT player INTO uid FROM sessions WHERE token=p->>'token' AND expires>now();
    IF uid IS NULL THEN RETURN '{"error":"請先登入","status":401}'; END IF;
  END IF;
  IF action IN ('register','login') THEN
    INSERT INTO sessions(token,player) VALUES(p->>'token',uid);
    RETURN jsonb_build_object('id',uid);
  END IF;
  IF action='logout' THEN DELETE FROM sessions WHERE token=p->>'token'; RETURN '{}'; END IF;
  IF action='roster' THEN
    SELECT jsonb_build_object('account',(SELECT name FROM players WHERE id=uid),'characters',COALESCE(jsonb_agg(
      sheet || jsonb_build_object('id',id,'name',name,'active',(SELECT id FROM expeditions WHERE character_id=characters.id AND result IS NULL))
      ORDER BY id),'[]'::jsonb)) INTO value FROM characters WHERE player=uid;
    RETURN value;
  END IF;
  IF action='create' THEN
    PERFORM id FROM players WHERE id=uid FOR UPDATE;
    IF (SELECT count(*) FROM characters WHERE player=uid)>=12 THEN RETURN '{"error":"角色欄位已滿","status":409}'; END IF;
    INSERT INTO characters(player,name,sheet) VALUES(uid,p->>'name',p->'sheet') RETURNING id INTO cid;
    RETURN jsonb_build_object('id',cid);
  END IF;
  cid:=(p->>'cid')::bigint;
  SELECT * INTO c FROM characters WHERE id=cid AND player=uid FOR UPDATE;
  IF NOT FOUND THEN RETURN '{"error":"找不到角色","status":404}'; END IF;
  IF action='character' THEN RETURN c.sheet || jsonb_build_object('id',cid,'name',c.name); END IF;
  IF action='equip' THEN
    IF NOT (c.sheet->'inventory' @> jsonb_build_array(jsonb_build_object('id',p->>'item'))) THEN RETURN '{"error":"沒有這件裝備","status":400}'; END IF;
    IF EXISTS (SELECT FROM expeditions WHERE character_id=cid AND result IS NULL) THEN RETURN '{"error":"請先結束遠征","status":409}'; END IF;
    UPDATE characters SET sheet=jsonb_set(sheet,'{equipped}',p->'item') WHERE id=cid; RETURN '{}';
  END IF;
  IF action='start' THEN
    SELECT * INTO r FROM expeditions WHERE character_id=cid AND result IS NULL;
    IF NOT FOUND THEN
      INSERT INTO expeditions(id,character_id,state) VALUES((p->>'rid')::uuid,cid,p->'state') RETURNING * INTO r;
    END IF;
    RETURN jsonb_build_object('rid',r.id,'state',r.state,'seq',r.seq);
  END IF;
  rid:=(p->>'rid')::uuid;
  SELECT * INTO r FROM expeditions WHERE id=rid AND character_id=cid FOR UPDATE;
  IF NOT FOUND THEN RETURN '{"error":"找不到遠征","status":404}'; END IF;
  IF action='resume' THEN RETURN jsonb_build_object('rid',rid,'state',r.state,'result',r.result,'seq',r.seq); END IF;
  IF r.result IS NOT NULL THEN RETURN r.result; END IF;
  IF action='checkpoint' THEN
    UPDATE expeditions SET state=p->'state',seq=(p->>'seq')::integer,updated_at=now() WHERE id=rid AND seq<(p->>'seq')::integer;
    RETURN '{}';
  END IF;
  IF action='finish' THEN
    final_sheet:=p->'sheet';
    UPDATE characters SET sheet=final_sheet WHERE id=cid;
    UPDATE expeditions SET state=p->'state',result=p->'result',updated_at=now() WHERE id=rid;
    RETURN p->'result';
  END IF;
  RETURN '{"error":"未知操作","status":400}';
EXCEPTION WHEN unique_violation THEN RETURN '{"error":"這個名稱已被使用","status":409}';
END $$;
