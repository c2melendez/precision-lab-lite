import unittest
from source_census import scan_text, census, ROOT, mapped_ler_ids, ler_unmapped_queue, sha

class SourceCensusTests(unittest.TestCase):
    def test_first_cell_only_and_recording_section(self):
        rows=scan_text("# Operations\n| LM-T-01 | expression |\n| see LM-T-02 | note |\n| LM-T-03..04 | range |\n## Plantilla de registro de resultados (copiar y completar)\n| LM-T-01 | example |\n")
        self.assertEqual([r["id"] for r in rows],["LM-T-01","LM-T-01"])
        self.assertEqual([r["recording_example"] for r in rows],[False,True])
    def test_unverified_contract_metrics_remain_unknown(self):
        result=census(ROOT)
        self.assertEqual(len(result["matrices"]),9)
        self.assertEqual(result["authority"],"DIAGNOSTIC_ONLY_NO_PASS")
        self.assertEqual(result["status"],"SOURCE_CENSUS_RECONSTRUCTED")
        self.assertEqual(result["raw_id_table_rows"],3457)
        self.assertEqual(result["candidate_case_rows"],3451)
        self.assertEqual(result["candidate_cohort_sha256"],"220241c4d87421bd373fb12b2beb33ccbedc7a4fd89b40a81bb5b43c043d6067")
        self.assertTrue(all(g["example_scope_ok"] for g in result["matrices"].values()))
        for k in ("contractual_denominator","contractual_pass_count","global_percentage","net_accepted_delta"):
            self.assertIsNone(result[k])

    def test_family_and_namespace_projection(self):
        result=census(ROOT)
        self.assertEqual(result["namespaced_unique_source_ids"],3451)
        for matrix in result["matrices"].values():
            self.assertEqual(sum(r["source_cases"] for r in matrix["source_families"].values()),
                             matrix["candidate_case_rows"])
        ler=result["matrices"]["LER"]
        self.assertEqual(ler["declared_native_witnesses"],540)
        self.assertEqual(ler["without_declared_witness"],0)
        self.assertEqual(sum(f["declared_native_witnesses"] for f in ler["source_families"].values()),540)
        self.assertTrue(all(f["contractual_accepted"] is None for f in ler["source_families"].values()))
        self.assertEqual(ler["source_families"]["LM-V"]["declared_native_witnesses"],9)
        self.assertIsNone(result["local_authority_inventory"]["contractual_scope_complete"])

    def test_manifest_shape_and_duplicate_rejection(self):
        self.assertEqual(mapped_ler_ids({"suite":["LM-M-01"]}),{"LM-M-01"})
        self.assertEqual(mapped_ler_ids({"module":{"test":["LM-M-01"]}}),{"LM-M-01"})
        with self.assertRaises(ValueError):
            mapped_ler_ids({"a":["LM-M-01"],"b":["LM-M-01"]})

    def test_queue_exact_source_identity_and_no_capability_claim(self):
        raw=b"# Operations\n| LM-T-01 | a |\n| LM-T-02 | b |\n| LM-V-01 | c |\n"
        rows=scan_text(raw.decode())
        q=ler_unmapped_queue(raw,rows,{"LM-T-01"})
        self.assertEqual([r["id"] for r in q],["LM-T-02","LM-V-01"])
        for row in q:
            self.assertEqual(row["row_sha256"],sha(row["source_row"].encode()))
            self.assertEqual(row["source_row"],raw.decode().splitlines()[row["line"]-1])
            self.assertEqual(row["status"],"NO_DECLARED_NATIVE_WITNESS")
        with self.assertRaises(ValueError):
            ler_unmapped_queue(raw,rows,{"UNKNOWN-01"})
        with self.assertRaises(ValueError):
            ler_unmapped_queue(raw,rows+[rows[0]],set())
        with self.assertRaises(ValueError):
            ler_unmapped_queue(raw.replace(b"| b |",b"| d |"),rows,{"LM-T-01"})

    def test_real_queue_partitions_source_manifest_without_duplicate_ledger(self):
        from collections import Counter
        from batch_v2 import LER_MANIFEST
        result=census(ROOT)
        ler=result["matrices"]["LER"]
        q=ler["unmapped_native_work_queue"]
        ids=[r["id"] for r in q["rows"]]
        self.assertEqual(len(ids),0)
        self.assertEqual(len(set(ids)),0)
        self.assertFalse(set(ids)&mapped_ler_ids(LER_MANIFEST))
        self.assertTrue({"DV-L-02","DV-E-02","DV-R-02","DV-R-06","DV-M-08","DV-T-13"} <= mapped_ler_ids(LER_MANIFEST))
        self.assertTrue({f"IT-{family}-{n:02d}" for family,limit in (("L",12),("E",15),("R",15)) for n in range(1,limit+1)} <= mapped_ler_ids(LER_MANIFEST))
        self.assertTrue({f"IT-{family}-{n:02d}" for family,limit in (("M",10),("T",12)) for n in range(1,limit+1)} <= mapped_ler_ids(LER_MANIFEST))
        new_limits={"LM-E-02","LM-E-05","LM-M-03","LM-M-10","LM-M-11","LM-M-15","LM-M-16"}
        new_integrals={f"ID-L-{n:02d}" for n in [*range(1,12),13]}|{f"ID-E-{n:02d}" for n in (1,2,3,11,17,18)}|{f"ID-R-{n:02d}" for n in range(1,12)}
        self.assertEqual(len(new_limits|new_integrals),36)
        self.assertTrue((new_limits|new_integrals)<=mapped_ler_ids(LER_MANIFEST))
        self.assertFalse((new_limits|new_integrals)&set(ids))
        residual=set(["ID-E-04","ID-E-05","ID-E-08","ID-E-09","ID-E-10","ID-E-12","ID-E-13","ID-E-14","ID-E-15","ID-E-16","ID-L-12","ID-M-01","ID-M-02","ID-M-03","ID-M-04","ID-M-05","ID-M-06","ID-M-07","ID-M-08","ID-M-09","ID-M-10","ID-M-11","ID-M-12","ID-M-13","ID-M-15","ID-M-16","ID-M-17","ID-M-18","ID-M-19","ID-M-20","ID-R-12","ID-R-13","ID-R-16","ID-R-17","ID-R-18","ID-R-19","ID-R-20","ID-R-21"])
        self.assertEqual(len(residual),38)
        self.assertTrue(residual<=mapped_ler_ids(LER_MANIFEST))
        self.assertFalse(residual&set(ids))
        new_ids=set(["ID-E-06","ID-E-07","ID-M-14","ID-R-14","ID-R-15","CL-01","CL-02","CL-03","CL-04","CL-05","CL-06","CL-07","CL-08"])
        self.assertEqual(len(new_ids),13)
        self.assertTrue(new_ids<=mapped_ler_ids(LER_MANIFEST))
        self.assertFalse(new_ids&set(ids))
        series=set(["SP-12","SP-13","SP-14","SP-15","SP-16","SP-17","SP-18"])
        self.assertEqual(len(series),7)
        self.assertTrue(series<=mapped_ler_ids(LER_MANIFEST))
        self.assertFalse(series&set(ids))
        identities=set(["SP-01","SP-02","SP-03","SP-04","SP-05","SP-06","SP-07","SP-08","SP-09","SP-10","SP-11","SP-19","SP-20","SP-21"])
        self.assertEqual(len(identities),14)
        self.assertTrue(identities<=mapped_ler_ids(LER_MANIFEST))
        self.assertFalse(identities&set(ids))
        self.assertFalse(any(i.startswith("SP-") for i in ids))
        domains=set(["CL-09","CL-10","CL-11","CL-12","CL-13","CL-14","CL-15","CL-16","CL-17","CL-18","CL-19","CL-20","CL-21","CL-22"])
        self.assertEqual(len(domains),14)
        self.assertTrue(domains<=mapped_ler_ids(LER_MANIFEST))
        self.assertFalse(any(i.startswith("CL-") for i in ids))
        robust=set(["RN-01","RN-02","RN-03","RN-04","RN-05","RN-06","RN-07","RN-08","RN-09","RN-10","RN-11","RN-12"])
        self.assertEqual(len(robust),12)
        self.assertTrue(robust<=mapped_ler_ids(LER_MANIFEST))
        self.assertFalse(any(i.startswith("RN-") for i in ids))
        self.assertTrue(set(["DV-E-11","DV-E-12","DV-L-14","DV-M-11","DV-M-12","DV-M-13","DV-M-14","DV-M-15","DV-R-09","DV-R-10","DV-R-11","DV-R-12","DV-R-13","IT-S-01","IT-S-02","IT-S-03","IT-S-04","IT-S-05","IT-S-06","IT-S-07","LM-M-12","LM-M-13","LM-V-01","LM-V-02","LM-V-03","LM-V-04","LM-V-05","LM-V-06","LM-V-07","LM-V-08","LM-V-09"]) <= mapped_ler_ids(LER_MANIFEST))
        self.assertEqual(len(ids)+len(mapped_ler_ids(LER_MANIFEST)),540)
        self.assertEqual(q["count"],ler["without_declared_witness"])
        self.assertEqual(q["source_sha256"],ler["source_sha256"])
        self.assertEqual(q["authority"],"SOURCE_BACKED_CANDIDATE_QUEUE_ONLY_NO_PASS")
        counts=Counter(r["family"] for r in q["rows"])
        for name,f in ler["source_families"].items():
            self.assertEqual(counts[name],f["without_declared_witness"])
        self.assertIsNone(result["contractual_denominator"])
        self.assertIsNone(result["contractual_pass_count"])

    def test_archived_test_link_requires_exact_product_blob_and_source_case(self):
        from hashlib import sha1
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from source_census import historical_test_refs

        with TemporaryDirectory() as directory:
            root = Path(directory)
            base = root / "qa/certification"
            base.mkdir(parents=True)
            test = root / "tests/case.audit.test.ts"
            test.parent.mkdir()
            data = b'const caseId = "AS-EXP-01";'
            test.write_bytes(data)
            blob = sha1(b"blob " + str(len(data)).encode() + b"\x00" + data).hexdigest()
            report = base / "ALGEBRA114_example_ACCEPTANCE.md"
            report.write_text(f"# AS-EXP-01\nPASS_SCOPED\nTest: tests/case.audit.test.ts blob {blob}\n"
                              "https://github.com/c2melendez/precision-lab-lite/actions/runs/123\n")
            ids = {"AS114": {"AS-EXP-01"}}
            self.assertEqual([row["id"] for row in historical_test_refs(base, "lite", ids)], ["AS-EXP-01"])
            self.assertEqual(historical_test_refs(base, "plus", ids), [])
            self.assertEqual(historical_test_refs(base, "lite", {}), [])
            test.write_bytes(data + b" ")
            self.assertEqual(historical_test_refs(base, "lite", ids), [])

if __name__=="__main__":
    unittest.main()
