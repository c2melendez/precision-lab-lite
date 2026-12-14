import tempfile
from pathlib import Path
import unittest
from adjudication_intake import triage,historical_refs

class IntakeTests(unittest.TestCase):
    def test_no_authority_from_prose(self):
        r=triage([{"id":"DV-M-03","observation":"REVIEW_TEST_OK"}],[],
                 {"DV-M-03":[{"path":"ACCEPTANCE.md"}]})[0]
        self.assertEqual(r["status"],"STRUCTURED_AUTHORITY_REQUIRED")
        self.assertEqual(r["certification"],"REVIEW")

    def test_structured_scope_and_overlap(self):
        rows=[{"id":"DV-M-03","observation":"REVIEW_TEST_OK"}]
        spec={"matrix":"LER","ids":["DV-M-03"],"status":"STRUCTURED_SCOPE_VALID_NOT_ACCEPTED"}
        self.assertEqual(triage(rows,[spec],{})[0]["status"],"REVIEW_CONTRACT_AND_LAYER_RECEIPTS")
        self.assertEqual(triage(rows,[spec,spec],{})[0]["status"],"RECONCILE_OVERLAPPING_AUTHORITY")
        self.assertEqual(triage(rows,[dict(spec,matrix="TR324")],{})[0]["status"],"STRUCTURED_AUTHORITY_REQUIRED")
        with self.assertRaises(ValueError):
            triage(rows+rows,[],{})

    def test_failure_and_missing_witness_take_precedence(self):
        rows=[{"id":"DV-M-03","observation":"FAIL_OBSERVED"},{"id":"DV-M-04","observation":"REVIEW_NO_MAPPED_TEST"}]
        self.assertEqual([r["status"] for r in triage(rows,[],{})],["DIAGNOSE_PRODUCT","NATIVE_WITNESS_REQUIRED"])

    def test_exact_mentions_not_substrings_or_expanded_ranges(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            path=root/"qa/certification/TEST_ACCEPTANCE.md"
            path.parent.mkdir(parents=True)
            path.write_text("DV-M-03..05\nDV-M-031\nDV-M-03-extra\nDV-M-04\n")
            refs,skipped=historical_refs(root,{"DV-M-03","DV-M-04","DV-M-05"})
            self.assertEqual(set(refs),{"DV-M-03","DV-M-04"})
            self.assertEqual(refs["DV-M-03"][0]["lines"],[1])
            self.assertEqual(refs["DV-M-04"][0]["authority"],"REFERENCE_ONLY_NOT_ACCEPTANCE")
            self.assertFalse(skipped)


class UICrosswalkTests(unittest.TestCase):
    def sample(self, fault=None):
        import io
        import json
        import zipfile
        import xml.etree.ElementTree as ET
        from adjudication_intake import UI_PROJECTS, UI_NAME, UI_XML, sha
        case = "EV-T-07"
        source = {"id":case,"operacion":"EV-T","source_row":"| EV-T-07 | N3 | " + chr(96) + "sin(10^22)" + chr(96) + " | expected |"}
        digest = "a"*64
        spec = {"run":21,"job":22,"artifact":23}
        archive = {"schema":"sci-ler-archive-integrity-v1","authority":"INTEGRITY_ONLY_NO_PASS_NO_REUSE",
                   "archive_bytes_verified":True,"reconstructed":True,"certification_pass_count":0,
                   "repository":"c2melendez/precision-lab-lite","checkout":"b"*40,
                   "per_id":[{"id":case,"source_sha256":digest,
                   "fixture_row_sha256":sha(json.dumps(source,sort_keys=True,ensure_ascii=False).encode()),
                   "observation":"REVIEW_TEST_OK"}]}
        root = ET.Element("testsuites",tests="3",failures="0",errors="0",skipped="0")
        out=io.BytesIO()
        with zipfile.ZipFile(out,"w") as z:
            for i, project in enumerate(sorted(UI_PROJECTS)):
                suite=ET.SubElement(root,"testsuite",name="ler-ev-symbolic-literal.spec.ts",
                    hostname=project,tests="1",failures="0",errors="0",skipped="0")
                test=ET.SubElement(suite,"testcase",classname="ler-ev-symbolic-literal.spec.ts",
                    name=case+" verifies the exact form and applicable scalar or domain view")
                path=f"test-results/{i}/attachments/{case}-hash.json"
                ET.SubElement(test,"system-out").text=f"[[ATTACHMENT|{path}]]"
                record={"schema":"sci-literal-ui-observation-v1","authority":"REVIEW_ONLY","matrix":"LER",
                    "repository":archive["repository"],"checkout":archive["checkout"],"runId":"21",
                    "runAttempt":"1","id":case,"project":project,"retry":0,"sourceSha256":digest,
                    "row":source["source_row"],"rowSha256":sha(source["source_row"].encode()),
                    "literal":"sin(10^22)","serialized":"sin(10^22)","reentry":"sin(10^22)",
                    "display":"sin(10^22)","reference":"expected","errors":[]}
                if i==0:
                    if fault=="foreign":record["checkout"]="c"*40
                    if fault=="row":record["rowSha256"]="d"*64
                    if fault=="retry":record["retry"]=1
                    if fault=="duplicate":record["project"]=sorted(UI_PROJECTS)[1]
                    if fault=="scientific":record["authority"]="PASS"
                    if fault=="failed":ET.SubElement(test,"failure")
                payload=json.dumps(record).encode()
                z.writestr(f"test-results/{i}/{UI_NAME}",payload)
                if not (i==0 and fault=="omitted"):
                    z.writestr(path,payload+(b" " if i==0 and fault=="attachment" else b""))
            z.writestr(UI_XML,ET.tostring(root))
        raw=out.getvalue()
        spec["digest"]=sha(raw) if fault!="digest" else "f"*64
        if fault=="engine":archive["per_id"][0]["fixture_row_sha256"]="e"*64
        return raw,spec,[source],digest,archive,{case}

    def test_crosswalk_preserves_both_hashes_without_acceptance(self):
        from adjudication_intake import reconcile_ui
        r=reconcile_ui(*self.sample())
        self.assertEqual(len(r["EV-T-07"]),3)
        self.assertTrue(all(v["fixture_row_sha256"]!=v["source_row_sha256"]
                            and v["status"]=="UI_OBSERVATION_REVIEW_ONLY" for v in r["EV-T-07"]))

    def test_rejects_tampered_or_incomplete_evidence(self):
        from adjudication_intake import reconcile_ui
        for fault in ("foreign","row","retry","duplicate","scientific","failed",
                      "omitted","attachment","digest","engine"):
            with self.subTest(fault=fault),self.assertRaises(ValueError):
                reconcile_ui(*self.sample(fault))
