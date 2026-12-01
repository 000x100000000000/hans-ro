import json
import os
import re
import subprocess
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent


class Database:
    def __init__(self):
        self.dsn = os.getenv("DATABASE_URL")
        self.native = os.getenv("COFFEE_POSTGRES")
        self.lock = threading.Lock()
        schema = (ROOT/"schema.sql").read_text("utf8")
        if self.dsn:
            import psycopg
            self.connect = psycopg.connect
            with self.connect(self.dsn) as con:
                con.execute(schema)
        elif self.native:
            self.local(schema)
        else:
            raise RuntimeError("Set DATABASE_URL or start with Start-Coffee.ps1")

    def local(self, sql):
        with self.lock:
            proc = subprocess.run([self.native, "--single", "-j", "-D", str(ROOT/"var/pg"), "postgres"],
                input=sql.strip()+"\n\n", capture_output=True, encoding="utf-8", errors="replace",
                timeout=30, creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        if proc.returncode or re.search(r"\b(ERROR|FATAL|PANIC):",proc.stderr):
            raise RuntimeError("PostgreSQL operation failed: "+proc.stderr.split("STATEMENT:")[0][-600:])
        return proc.stdout

    def call(self, action, **data):
        payload = json.dumps(data,ensure_ascii=False,separators=(",",":"))
        if self.dsn:
            with self.connect(self.dsn) as con:
                result = con.execute("SELECT coffee_call(%s,%s::jsonb)",(action,payload)).fetchone()[0]
        else:
            if not re.fullmatch("[a-z_]+",action):
                raise ValueError("Unknown database operation")
            encoded = payload.encode().hex()
            sql = f"SELECT encode(convert_to(coffee_call('{action}',convert_from(decode('{encoded}','hex'),'UTF8')::jsonb)::text,'UTF8'),'hex') AS reply;"
            match = re.search(r'reply = "([0-9a-f]+)"',self.local(sql))
            result = json.loads(bytes.fromhex(match[1])) if match else None
        if isinstance(result,dict) and "error" in result:
            raise GameError(result["error"],result["status"])
        return result


class GameError(Exception):
    def __init__(self,message,status=400):
        super().__init__(message)
        self.status=status
