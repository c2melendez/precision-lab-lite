import unittest
from historical_native_anchor import candidate, exact_log_witness

class HistoricalNativeAnchorTests(unittest.TestCase):
    def test_bilateral_independent_sha_and_run(self):
        doc={"path":"x.md","sha256":"f"*64,"text":
            "# Algebra229 AS-A-06 — aceptación bilateral\n"
            "**Estado: PASS_SCOPED bilateral — Lite y Plus.**\n"
            "Fuente: qa/certification/legacy_sources/matriz_algebra_simbolica.md.gz\n"
            "## Lite\n"
            "- SHA técnico: "+ "a"*40+"\n"
            "- Test: tests/lite.test.ts, blob "+ "b"*40+"\n"
            "- Acumulativo https://github.com/c2melendez/precision-lab-lite/actions/runs/123\n"
            "## Plus\n"
            "- SHA técnico: "+ "c"*40+"\n"
            "- Test: backend/tests/test_plus.py, blob "+ "d"*40+"\n"
            "- Acumulativo https://github.com/c2melendez/precision-lab-plus/actions/runs/456\n"}
        rows={("AS229","AS-A-06"):("s","r")}
        lite,err=candidate(doc,"lite",rows)
        plus,err2=candidate(doc,"plus",rows)
        self.assertIsNone(err)
        self.assertIsNone(err2)
        self.assertEqual(lite["technical_sha"],"a"*40)
        self.assertEqual(plus["technical_sha"],"c"*40)
        self.assertEqual([r["run"] for r in lite["run_references"]],[123])
        self.assertEqual([r["run"] for r in plus["run_references"]],[456])
        self.assertIsNone(plus["current_acceptance"])
    def test_missing_namespace(self):
        d={"text":"# Algebra229 AS-A-06\n**Estado: PASS_SCOPED bilateral.**","path":"x","sha256":"x"}
        self.assertEqual(candidate(d,"lite",{})[1],"UNRESOLVED_SOURCE_NAMESPACE")
    def test_log_rejects_command_skipped_and_failed(self):
        raw=("2026-01-01T00:00:00Z echo '✓ tests/a.test.ts (1 test)'\n"
             "2026-01-01T00:00:01Z ✓ tests/a.test.ts (1 test) 10ms\n"
             "2026-01-01T00:00:02Z ✓ tests/a.test.ts (0 tests)\n").encode()
        self.assertEqual(len(exact_log_witness(raw,"tests/a.test.ts","lite")),1)
        raw=b"tests/test_a.py::test_case SKIPPED\n tests/test_a.py::test_case PASSED [100%]\n echo tests/test_a.py::test_case PASSED\n"
        self.assertEqual(len(exact_log_witness(raw,"backend/tests/test_a.py","plus")),1)

if __name__=="__main__":
    unittest.main()
