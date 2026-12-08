CREATE SCHEMA IF NOT EXISTS localro;
CREATE TABLE IF NOT EXISTS localro.accounts (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 name text NOT NULL,
 password_hash text NOT NULL,
 doc jsonb NOT NULL DEFAULT '{}',
 rev bigint NOT NULL DEFAULT 0,
 recovery text NOT NULL DEFAULT 'declined',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS account_name ON localro.accounts(lower(name));
CREATE TABLE IF NOT EXISTS localro.migrations (
 account bigint NOT NULL REFERENCES localro.accounts(id),
 version text NOT NULL,
 before_doc jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account,version)
);
CREATE TABLE IF NOT EXISTS localro.sessions (
 token text PRIMARY KEY,
 account bigint NOT NULL REFERENCES localro.accounts(id),
 expires timestamptz NOT NULL DEFAULT now()+interval '14 days'
);
CREATE TABLE IF NOT EXISTS localro.writes (
 account bigint NOT NULL REFERENCES localro.accounts(id),
 wid text NOT NULL,
 digest text NOT NULL,
 reply jsonb NOT NULL,
 PRIMARY KEY(account,wid)
);
CREATE TABLE IF NOT EXISTS localro.runs (
 id text PRIMARY KEY,
 account bigint NOT NULL REFERENCES localro.accounts(id),
 key text NOT NULL,
 character_id text NOT NULL,
 stage text NOT NULL,
 request jsonb NOT NULL,
 started timestamptz NOT NULL DEFAULT now(),
 result jsonb,
 UNIQUE(account,key)
);
CREATE TABLE IF NOT EXISTS localro.names (
 name text PRIMARY KEY,
 account bigint NOT NULL REFERENCES localro.accounts(id),
 character_id text NOT NULL,
 UNIQUE(account,character_id)
);
CREATE TABLE IF NOT EXISTS localro.tower_runs (
 id text PRIMARY KEY,
 account bigint NOT NULL REFERENCES localro.accounts(id),
 character_id text NOT NULL,
 seed integer NOT NULL,
 wave integer NOT NULL,
 initial jsonb NOT NULL,
 packets jsonb NOT NULL DEFAULT '[]',
 status jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_tower_run ON localro.tower_runs(account) WHERE status IS NULL;
CREATE TABLE IF NOT EXISTS localro.services (
 account bigint NOT NULL REFERENCES localro.accounts(id),
 key text NOT NULL,
 value jsonb NOT NULL,
 PRIMARY KEY(account,key)
);
CREATE TABLE IF NOT EXISTS localro.recovery_tickets (
 ticket text PRIMARY KEY,
 account bigint NOT NULL REFERENCES localro.accounts(id),
 expires timestamptz NOT NULL DEFAULT now()+interval '30 minutes'
);
CREATE TABLE IF NOT EXISTS localro.guest_names (
 name text PRIMARY KEY,
 guest text NOT NULL,
 character_id text NOT NULL,
 UNIQUE(guest,character_id)
);
