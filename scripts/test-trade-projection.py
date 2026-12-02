"""The real equipment UI consumes these fields even when trading is unavailable."""
import os
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault('DATABASE_URL', 'postgresql://unused')
from standalone import save_reply,client_reply


class TradeProjection(unittest.TestCase):
    def reply(self):
        return save_reply(dict(id=1, name='contractqa', rev=0, doc={}, recovery='declined'))

    def test_empty_projection_matches_equipment_and_inventory_consumers(self):
        trade = self.reply()['trade']
        self.assertEqual(trade, dict(uids=[], bound=[], cards={}, ores={}, kafra=0))

    def test_projection_is_not_shared_mutable_state(self):
        one = self.reply()['trade']; two = self.reply()['trade']
        one['uids'].append('synthetic')
        one['cards']['synthetic'] = 1
        self.assertEqual(two['uids'], [])
        self.assertEqual(two['cards'], {})

    def test_legacy_receipt_projection_does_not_change_saved_result(self):
        original = dict(rev=7, doc={'account.v1':'{}'}, trade={}, result={'paid':200})
        repaired = client_reply(original)
        self.assertEqual(repaired['rev'], original['rev'])
        self.assertEqual(repaired['doc'], original['doc'])
        self.assertEqual(repaired['result'], original['result'])
        self.assertEqual(repaired['trade'], dict(uids=[],bound=[],cards={},ores={},kafra=0))
        self.assertEqual(original['trade'], {})


if __name__ == '__main__':
    unittest.main(verbosity=2)
