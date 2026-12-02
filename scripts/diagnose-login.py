"""Read-only login diagnostics. Run from /app; never prints account documents or hashes."""
import argparse
import json
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path.cwd()))
from standalone import connect, native, save_reply


def probe(stage, operation):
    try:
        result = operation()
        print(stage + ': PASS', flush=True)
        return result
    except Exception as error:
        code = getattr(error, 'body', {}).get('error')
        suffix = ' code=' + code if code in {'bad', 'missing', 'unsupported', 'native'} else ''
        print(stage + ': FAIL type=' + type(error).__name__ + suffix, flush=True)
        return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('name')
    args = parser.parse_args()
    if not re.fullmatch(r'[A-Za-z0-9_]{3,16}', args.name):
        parser.error('Expected a 3-16 character ASCII account name')
    with connect() as con:
        con.execute('SET TRANSACTION READ ONLY')
        account = con.execute('SELECT * FROM localro.accounts WHERE lower(name)=lower(%s)', (args.name,)).fetchone()
    print('account_exists: ' + str(account is not None), flush=True)
    if account is None:
        return 1
    valid_hash = isinstance(account['password_hash'], str) and bool(re.fullmatch('[0-9a-f]{32}:[0-9a-f]{128}', account['password_hash']))
    print('password_hash_format: ' + ('PASS' if valid_hash else 'FAIL'), flush=True)
    chars = probe('decode_characters', lambda: json.loads(account['doc'].get('characters.v1', '[]')))
    if isinstance(chars, list):
        print('character_count: ' + str(len(chars)), flush=True)
        probe('login_migration_gate', lambda: any(c.get('promotion') and c.get('jobLevel', 0) >= 50 for c in chars))
        result = probe('native_migration_in_memory', lambda: native(account['doc'], {'op': 'secondJobsMigrate'}))
        if isinstance(result, dict):
            print('migration_changed_count: ' + str(len(result.get('changed', []))), flush=True)
    probe('encode_login_reply', lambda: json.dumps(save_reply(account), allow_nan=False))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
