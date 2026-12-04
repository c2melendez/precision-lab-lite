import unittest
from historical_authority_audit import inspect_document, sha

class HistoricalAuthorityTests(unittest.TestCase):
    def test_negated_pass_is_not_acceptance(self):
        raw=b"EV-L-04 NO PASS; S19 BLOCKED. Decision pending.\n"
        d=inspect_document("qa/certification/example_ACCEPTANCE.md",raw,{"EV-L-04":{"LER"}})
        self.assertEqual(d["authority"],"HISTORICAL_REFERENCE_ONLY_NOT_ACCEPTANCE")
        self.assertEqual(d["mentions"][0]["classification"],"UNIQUE_SOURCE_REFERENCE_ONLY")
        self.assertIn("PASS",d["context"][0]["decision_tokens"])
        self.assertEqual(d["context"][0]["text"],raw.decode().strip())
        self.assertEqual(d["context"][0]["line_sha256"],sha(raw.rstrip(b"\n")))
    def test_ambiguous_id_never_selects_matrix(self):
        d=inspect_document("TR324_ACCEPTANCE.md",b"EV-01 PASS\n",{"EV-01":{"LER","TR324"}})
        self.assertEqual(d["mentions"][0]["classification"],"AMBIGUOUS_MATRIX_REFERENCE")
        self.assertEqual(d["mentions"][0]["matrices"],["LER","TR324"])
    def test_unknown_and_range_not_expanded(self):
        d=inspect_document("x.md",b"EV-L-01..EV-L-03 EV-L-99\n",{"EV-L-01":{"LER"},"EV-L-02":{"LER"},"EV-L-03":{"LER"}})
        self.assertEqual({m["id"] for m in d["mentions"]},{"EV-L-01","EV-L-03"})
    def test_authority_and_gate_preserved_verbatim(self):
        line="Autoridad: decisión del responsable; SG28, DIST-01 y EV-D-01 obligatorios."
        d=inspect_document("x.md",line.encode(),{})
        self.assertEqual(d["context"][0]["text"],line)
        self.assertTrue(d["context"][0]["authority_language"])
        self.assertEqual(d["context"][0]["gate_tokens"],["DIST-01","EV-D-01","SG28"])
