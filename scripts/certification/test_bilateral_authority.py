import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from source_census import ROOT, census

class BilateralAuthorityTests(unittest.TestCase):
    def test_exact_local_queue(self):
        result=census(ROOT)
        queue=result["local_authority_inventory"]["case_review_queue"]
        self.assertEqual(queue["count"],3451)
        self.assertEqual(len({(r["matrix"],r["id"]) for r in queue["rows"]}),3451)
        self.assertEqual(sum(queue["counts"].values()),3451)
        self.assertIsNone(result["contractual_pass_count"])
        self.assertIsNone(result["contractual_denominator"])
        for key,group in result["matrices"].items():
            self.assertEqual(sum(group["authority_review_counts"].values()),group["candidate_case_rows"])
    def test_foreign_manifest_forbidden(self):
        with TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/"backend/app").mkdir(parents=True)
            with self.assertRaisesRegex(ValueError,"Foreign product native manifest"):
                census(root)
    def test_no_projection_is_unknown_not_zero(self):
        result=census(ROOT,use_native_manifest=False)
        self.assertNotIn("declared_native_witnesses",result["matrices"]["LER"])
        self.assertTrue(all(x["declared_native_witnesses"] is None for x in result["matrices"]["LER"]["source_families"].values()))
        self.assertEqual(result["native_manifest_projection"],"NOT_PROJECTED_FOREIGN_CHECKOUT")
