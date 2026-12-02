"""Exercise the actual Node bridge over subprocess pipes; no database or player data."""
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]


def document(promoted=True):
    chars = []
    for i in range(13):
        char = dict(id='pipe-qa-' + str(i), name='Pipe QA ' + str(i), job='swordsman',
                    slot=i, level=1, exp=0, jobLevel=50, jobExp=0, talents={}, equipped={},
                    look=dict(gender='m', hair=0, hairColor=0, cloth=0))
        if promoted:
            char['promotion'] = 'knight'
        chars.append(char)
    return {'characters.v1': json.dumps(chars),
            'account.v1': json.dumps(dict(inventory=[], cards={}, kafra=0, materials={}, unlocks=[])),
            'stages-seen.v1.pipe-qa-0': json.dumps(['\u5496\u5561' * 150000], ensure_ascii=False)}


class NativePipe(unittest.TestCase):
    def invoke(self, doc, op='secondJobsMigrate'):
        return subprocess.run(['node', str(ROOT / 'scripts/native-ledger.mjs')],
                              input=json.dumps({'doc': doc, 'body': {'op': op}}),
                              capture_output=True, text=True, encoding='utf8', timeout=30, cwd=ROOT)

    def decode(self, result):
        self.assertEqual(result.returncode, 0, result.stderr)
        try:
            return json.loads(result.stdout)
        except json.JSONDecodeError:
            self.fail('Bridge exited successfully with incomplete JSON (%d output bytes)' %
                      len(result.stdout.encode('utf8')))

    def test_large_thirteen_character_migration(self):
        doc = document()
        reply = self.decode(self.invoke(doc))
        self.assertEqual(reply['doc']['stages-seen.v1.pipe-qa-0'], doc['stages-seen.v1.pipe-qa-0'])
        self.assertEqual(reply['doc']['account.v1'], doc['account.v1'])
        self.assertEqual(len(reply['changed']), 13)
        for char in json.loads(reply['doc']['characters.v1']):
            self.assertEqual((char['job'], char['jobLevel']), ('knight', 1))
        again = self.decode(self.invoke(reply['doc']))
        self.assertEqual(again, {'doc': reply['doc'], 'changed': []})

    def test_large_unchanged_document(self):
        doc = document(False)
        self.assertEqual(self.decode(self.invoke(doc)), {'doc': doc, 'changed': []})

    def test_large_ascii_json(self):
        doc = document(False)
        doc['stages-seen.v1.pipe-qa-0'] = json.dumps(['x' * 900000])
        self.assertEqual(self.decode(self.invoke(doc)), {'doc': doc, 'changed': []})

    def test_rejected_operation_contract(self):
        result = self.invoke({'characters.v1': '[]', 'account.v1': '{}'}, 'not-an-operation')
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stderr, 'unsupported')
        self.assertEqual(result.stdout, '')


if __name__ == '__main__':
    unittest.main(verbosity=2)
