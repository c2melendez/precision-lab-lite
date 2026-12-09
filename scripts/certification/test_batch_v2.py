import tempfile
import unittest
from pathlib import Path
from batch_v2 import observations,row_state,sources,fixture,ROOT,trig_fixture,trig_matches,ler_fixture,report

class BatchV2Tests(unittest.TestCase):
    def test_real_sources_and_fixture(self):
        self.assertEqual(len(sources(ROOT)),9)
        self.assertEqual(len(fixture(ROOT)[0]),153)

    def test_ler_inventory_and_namespace(self):
        rows,digest=ler_fixture(ROOT)
        self.assertEqual(len(rows),540)
        ids={r["id"] for r in rows}
        ev={f"EV-{family}-{i:02d}" for family,n in
            (("L",14),("E",14),("R",14),("M",13),("T",12)) for i in range(1,n+1)}
        self.assertEqual({i for i in ids if i.startswith("EV-")},ev)
        xml="""<testsuite>
        <testcase classname="tests/trigonometryEvL01to14.audit.test.ts" name="group &gt; EV-L-01: evaluates"/>
        <testcase classname="tests/logExpEvE01to14.audit.test.ts" name="group &gt; EV-E-01: evaluates"><failure/></testcase>
        <testcase classname="tests/radicalsEvR01to14.audit.test.ts" name="group &gt; source row EV-R-01"/>
        <testcase classname="tests/logExpEvM01to13.audit.test.ts" name="group &gt; EV-M-01..13"/>
        <testcase classname="tests/trigonometryClGrBatch.audit.test.ts" name="group &gt; CL-01: evaluates"/>
        <testcase classname="tests/logExpEvT01to12.audit.test.ts" name="group &gt; EV-T-01: evaluates"><skipped/></testcase>
        </testsuite>"""
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml"
            path.write_text(xml)
            result=report(ROOT,path,"lite","sha","run","1",1,"LER")
        by_id={r["id"]:r for r in result["rows"]}
        self.assertEqual(by_id["EV-L-01"]["observation"],"REVIEW_TEST_OK")
        self.assertEqual(by_id["EV-E-01"]["observation"],"FAIL_OBSERVED")
        self.assertEqual(by_id["EV-R-01"]["observation"],"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(by_id["EV-M-01"]["observation"],"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(by_id["CL-01"]["observation"],"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(by_id["EV-T-01"]["observation"],"REVIEW_SKIPPED")
        self.assertEqual(result["certification_pass_count"],0)
        self.assertEqual(len(result["rows"]),540)

    def test_trig_source_and_mapping(self):
        rows,digest=trig_fixture(ROOT)
        self.assertEqual(len(rows),324)
        ids={r["id"] for r in rows}
        self.assertEqual(trig_matches("test_it_hi_01_numeric",ids),{"IT-HI-01"})
        self.assertEqual(trig_matches("EV-D-01 and EV-D-02",ids),{"EV-D-01","EV-D-02"})
        self.assertEqual(trig_matches("IT-HI-99",ids),set())
        xml='<testsuite><testcase name="matrix contains IT-HI-01"/><testcase name="test_numeric[IT-HI-02-expression]"><skipped/></testcase><testcase name="IT-HI-03"><failure/></testcase></testsuite>'
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml"
            path.write_text(xml)
            mapped,other=observations(path,ids,"TR324")
        self.assertEqual(row_state(mapped["IT-HI-01"]),"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(row_state(mapped["IT-HI-02"]),"REVIEW_SKIPPED")
        self.assertEqual(row_state(mapped["IT-HI-03"]),"FAIL_OBSERVED")
        self.assertEqual(len(other),1)

    def test_trig_context_is_not_acceptance(self):
        ids=["EC-D-01","EC-D-02","LM-HI-01"]
        xml="""<testsuite>
        <testcase classname="tests/trigonometryEcD01.audit.test.ts" name="EC-D-01 &gt; solves both roots"/>
        <testcase classname="tests.test_trigonometry_lm_hi01" name="test_service"/>
        <testcase classname="tests/trigonometryEcD02.audit.test.ts" name="EC-D-02 &gt; anchors the equation in the frozen matrix"/>
        <testcase classname="tests/test_trigonometry_ec_d01_d02" name="test_service"/>
        </testsuite>"""
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml"
            path.write_text(xml)
            mapped,other=observations(path,ids,"TR324")
        self.assertEqual(row_state(mapped["EC-D-01"]),"REVIEW_CONTEXT_ONLY")
        self.assertEqual(row_state(mapped["LM-HI-01"]),"REVIEW_CONTEXT_ONLY")
        self.assertEqual(row_state(mapped["EC-D-02"]),"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(len(other),2)

    def test_range_anchor_and_capability_are_not_positive_witnesses(self):
        ids=["IT-HI-01","IT-HI-02","EV-H-01","EV-H-02","EV-H-03","EV-HI-11"]
        xml="""<testsuite>
        <testcase name="test_ev_h_01_to_03_values"/>
        <testcase name="test_inverse_hyperbolic_source_anchor[IT-HI-01-expected0]"/>
        <testcase name="test_it_hi_02_capability_unsupported"/>
        <testcase name="test_numeric[EV-H-02]"/>
        <testcase name="test_ev_hi_11_domain_error"/>
        </testsuite>"""
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml"
            path.write_text(xml)
            mapped,other=observations(path,ids,"TR324")
        self.assertEqual(row_state(mapped["EV-H-01"]),"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(row_state(mapped["IT-HI-01"]),"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(row_state(mapped["IT-HI-02"]),"REVIEW_CAPABILITY_NEGATIVE")
        self.assertEqual(row_state(mapped["EV-H-02"]),"REVIEW_TEST_OK")
        self.assertEqual(row_state(mapped["EV-HI-11"]),"REVIEW_TEST_OK")
        self.assertEqual(mapped["EV-HI-11"][0]["evidence_role"],"contract_negative")
        self.assertEqual(len(other),2)

    def test_conservative_mapping(self):
        xml = """<testsuites><testsuite>
        <testcase classname="tests/matricesMvA01to25.audit.test.ts" name="Group MV-A-01..25 &gt; MV-A-04 evaluates"/>
        <testcase name="MV-A-01 evaluates"/>
        <testcase name="test_mv_a_02_result"><failure/></testcase>
        <testcase name="test_mv_a_03_result"><skipped/></testcase>
        <testcase name="MV-A-01 retry"><error/></testcase>
        <testcase name="MV-A-02 and MV-A-03 summary"/>
        <testcase name="source integrity"/>
        </testsuite></testsuites>"""
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml"
            path.write_text(xml)
            rows,other=observations(path,["MV-A-01","MV-A-02","MV-A-03","MV-A-04","MV-A-05"])
        self.assertEqual(row_state(rows["MV-A-01"]),"FAIL_OBSERVED")
        self.assertEqual(row_state(rows["MV-A-02"]),"FAIL_OBSERVED")
        self.assertEqual(row_state(rows["MV-A-03"]),"REVIEW_SKIPPED")
        self.assertEqual(row_state(rows["MV-A-04"]),"REVIEW_TEST_OK")
        self.assertEqual(row_state(rows["MV-A-05"]),"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(len(other),2)
        self.assertEqual(row_state([{"status":"TEST_OK_OBSERVED"}]),"REVIEW_TEST_OK")


    def test_ler_manifest_limits_scope_and_rejects_duplicates(self):
        from batch_v2 import LER_MANIFEST
        rows,_=ler_fixture(ROOT)
        self.assertEqual(sum(len(ids) for ids in LER_MANIFEST.values()),540)
        xml="""<testsuite>
        <testcase classname="tests/logExpEcL04to08.audit.test.ts" name="group &gt; EC-L-04: native witness"/>
        <testcase classname="tests/logExpEcL04to08.audit.test.ts" name="group &gt; EC-L-06: wrong suite"/>
        <testcase classname="unreviewed/logExpEcL04to08.audit.test.ts" name="group &gt; EC-L-05: wrong directory"/>
        <testcase classname="tests/logExpEcM01to14.audit.test.ts" name="group &gt; LM-E-02: excluded"/>
        <testcase classname="tests/logExpEcM01to14.audit.test.ts" name="group &gt; LM-L-01: witness and EC-E-01"/>
        <testcase classname="tests/logExpEcM01to14.audit.test.ts" name="group &gt; LM-L-02: duplicate"/>
        <testcase classname="tests/logExpEcM01to14.audit.test.ts" name="group &gt; LM-L-02: duplicate"/>
        <testcase classname="tests/logExpEcM01to14.audit.test.ts" name="group &gt; LM-L-03: duplicate with failure"/>
        <testcase classname="tests/logExpEcM01to14.audit.test.ts" name="group &gt; LM-L-03: duplicate with failure"><failure/></testcase>
        <testcase classname="logExpEcM01to14.audit.test.ts" name="group &gt; LM-L-04: native witness"/>
        </testsuite>"""
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml"
            path.write_text(xml)
            result=report(ROOT,path,"lite","sha","run","1",1,"LER")
        by={r["id"]:r for r in result["rows"]}
        self.assertEqual(by["EC-L-04"]["observation"],"REVIEW_TEST_OK")
        for i in ("EC-L-06","EC-L-05","LM-E-02","LM-L-01"):
            self.assertEqual(by[i]["observation"],"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(by["LM-L-02"]["observation"],"REVIEW_DUPLICATE")
        self.assertEqual(by["LM-L-03"]["observation"],"FAIL_OBSERVED")
        self.assertEqual(by["LM-L-04"]["observation"],"REVIEW_TEST_OK")
        self.assertEqual(by["LM-L-04"]["tests"][0]["channel"],"native_engine_call")
        self.assertEqual(len(result["mapping_sha256"]),64)
        self.assertEqual(result["certification_pass_count"],0)
        self.assertEqual(len(result["unmapped_tests"]),4)

    def test_ler_final_families_exact_scope_and_capability_negative(self):
        from batch_v2 import LER_MANIFEST
        suites = {
            "tests/lerFinalDerivatives.audit.test.ts": ["DV-E-11","DV-E-12","DV-L-14","DV-M-11","DV-M-12","DV-M-13","DV-M-14","DV-M-15","DV-R-09","DV-R-10","DV-R-11","DV-R-12","DV-R-13"],
            "tests/lerFinalLimitsSpecial.audit.test.ts": ["IT-S-01","IT-S-02","IT-S-03","IT-S-04","IT-S-05","IT-S-06","IT-S-07","LM-M-12","LM-M-13","LM-V-01","LM-V-02","LM-V-03","LM-V-04","LM-V-05","LM-V-06","LM-V-07","LM-V-08","LM-V-09"],
        }
        ids = [i for group in suites.values() for i in group]
        self.assertEqual(len(set(ids)),31)
        for suite, group in suites.items():
            self.assertEqual(set(LER_MANIFEST[suite]),set(group))
        xml = "<testsuite>"
        for suite, group in suites.items():
            for i in group:
                marker = " [capability-negative]" if i in ("IT-S-06","IT-S-07") else ""
                xml += f'<testcase classname="{suite}" name="{i}: native witness{marker}"/>'
        xml += '<testcase classname="tests/lerFinalDerivatives.audit.test.ts" name="LM-V-01: wrong suite"/>'
        xml += '<testcase classname="unreviewed/lerFinalLimitsSpecial.audit.test.ts" name="IT-S-01: wrong directory"/>'
        xml += '<testcase classname="tests/lerFinalLimitsSpecial.audit.test.ts" name="RN-01: outside manifest"/></testsuite>'
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml"; path.write_text(xml)
            mapped,other=observations(path,ids+["RN-01"],"LER")
        self.assertEqual(len(other),3)
        self.assertEqual(row_state(mapped["RN-01"]),"REVIEW_NO_MAPPED_TEST")
        for i in ids:
            expected="REVIEW_CAPABILITY_NEGATIVE" if i in ("IT-S-06","IT-S-07") else "REVIEW_TEST_OK"
            self.assertEqual(row_state(mapped[i]),expected)
            self.assertEqual(mapped[i][0]["channel"],"native_engine_call")

    def test_ler_source_declared_non_elementary_is_scoped_not_pass(self):
        xml="""<testsuite>
        <testcase classname="tests/lerFinalLimitsSpecial.audit.test.ts" name="IT-S-06: [source-declared-non-elementary] declaration"/>
        <testcase classname="tests/lerFinalLimitsSpecial.audit.test.ts" name="IT-S-07: [source-declared-non-elementary] declaration"/>
        <testcase classname="tests/lerFinalLimitsSpecial.audit.test.ts" name="IT-S-01: [source-declared-non-elementary] invalid"/>
        <testcase classname="unreviewed/lerFinalLimitsSpecial.audit.test.ts" name="IT-S-06: [source-declared-non-elementary] invalid"/>
        <testcase classname="tests/lerFinalDerivatives.audit.test.ts" name="DV-E-11: [source-declared-non-elementary] invalid"/>
        </testsuite>"""
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml"; path.write_text(xml)
            result=report(ROOT,path,"lite","sha","run","1",0,"LER")
        by={r["id"]:r for r in result["rows"]}
        for id_ in ("IT-S-06","IT-S-07"):
            self.assertEqual(by[id_]["observation"],"REVIEW_TEST_OK")
            self.assertEqual(by[id_]["tests"][0]["evidence_role"],"contract_negative")
            self.assertEqual(by[id_]["certification"],"REVIEW")
        for id_ in ("IT-S-01","DV-E-11"):
            self.assertEqual(by[id_]["observation"],"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(len(result["unmapped_tests"]),3)
        self.assertEqual(result["certification_pass_count"],0)

    def test_ler_worker_channel_is_exact_and_separate(self):
        suite="tests/lerFinalLimitsSpecial.audit.test.ts"
        xml=f"""<testsuite>
        <testcase classname="{suite}" name="IT-S-01: exact engine"/>
        <testcase classname="{suite}" name="IT-S-01: [worker-channel] exact response"/>
        <testcase classname="{suite}" name="IT-S-06: [source-declared-non-elementary] engine diagnostic"/>
        <testcase classname="{suite}" name="IT-S-06: [worker-channel] [source-declared-non-elementary] diagnostic"/>
        <testcase classname="{suite}" name="IT-S-07: [worker-channel] failed"><failure/></testcase>
        <testcase classname="{suite}" name="LM-V-01: [worker-channel] outside scope"/>
        <testcase classname="unreviewed/lerFinalLimitsSpecial.audit.test.ts" name="IT-S-02: [worker-channel] invalid"/>
        <testcase classname="tests/lerFinalDerivatives.audit.test.ts" name="DV-E-11: [worker-channel] wrong suite"/>
        </testsuite>"""
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml"; path.write_text(xml)
            result=report(ROOT,path,"lite","sha","run","1",0,"LER")
        by={r["id"]:r for r in result["rows"]}
        for id_ in ("IT-S-01","IT-S-06"):
            self.assertEqual(by[id_]["observation"],"REVIEW_TEST_OK")
            self.assertEqual({x["channel"] for x in by[id_]["tests"]},{"native_engine_call","native_worker_call"})
            self.assertEqual(by[id_]["certification"],"REVIEW")
        self.assertTrue(all(x["evidence_role"]=="contract_negative" for x in by["IT-S-06"]["tests"]))
        self.assertEqual(by["IT-S-07"]["observation"],"FAIL_OBSERVED")
        for id_ in ("LM-V-01","IT-S-02","DV-E-11"):
            self.assertEqual(by[id_]["observation"],"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(len(result["unmapped_tests"]),3)
        self.assertEqual(result["certification_pass_count"],0)

    def test_tr324_rejects_conflicting_single_case_identity(self):
        xml="""<testsuite>
        <testcase classname="tests.test_trigonometry_ev_d01" name="test_numeric[EV-D-02]"/>
        <testcase classname="tests.test_trigonometry_ev_d03" name="test_numeric[EV-D-03]"/>
        <testcase classname="tests/trigonometryEvD04.audit.test.ts" name="EV-D-04 &gt; EV-D-05: value"/>
        <testcase classname="tests.test_trigonometry_ev_d_batch" name="test_numeric[EV-D-06]"/>
        </testsuite>"""
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"junit.xml"; path.write_text(xml)
            mapped,other=observations(path,[f"EV-D-{n:02d}" for n in range(1,7)],"TR324")
        for n in (1,2,4,5):
            self.assertEqual(row_state(mapped[f"EV-D-{n:02d}"]),"REVIEW_NO_MAPPED_TEST")
        for n in (3,6):
            self.assertEqual(row_state(mapped[f"EV-D-{n:02d}"]),"REVIEW_TEST_OK")
        self.assertEqual([x["mapping_basis"] for x in other],["conflicting_case_identity"]*2)

    def test_duplicate_identity_cannot_promote_or_mask_failure(self):
        for matrix,prefix in (("TR324","EV-D"),("MV153","MV-A")):
            with self.subTest(matrix=matrix), tempfile.TemporaryDirectory() as tmp:
                path=Path(tmp)/"junit.xml"
                path.write_text(f"""<testsuite>
                <testcase classname="native" name="{prefix}-01 result"/>
                <testcase classname="native" name="{prefix}-01 result"/>
                <testcase classname="native" name="{prefix}-02 result"/>
                <testcase classname="native" name="{prefix}-02 result"><failure/></testcase>
                <testcase classname="native" name="{prefix}-03 result"/>
                <testcase classname="independent" name="{prefix}-03 result"/>
                </testsuite>""")
                mapped,_=observations(path,[f"{prefix}-{n:02d}" for n in (1,2,3)],matrix)
                self.assertEqual(row_state(mapped[f"{prefix}-01"]),"REVIEW_DUPLICATE")
                self.assertEqual(row_state(mapped[f"{prefix}-02"]),"FAIL_OBSERVED")
                self.assertEqual(row_state(mapped[f"{prefix}-03"]),"REVIEW_TEST_OK")

    def test_ler_residual_derivatives_exact_native_scope(self):
        ids=["DV-L-02","DV-E-02","DV-R-02","DV-R-06","DV-M-08","DV-T-13"]
        xml="<testsuite>"+"".join(f'<testcase classname="tests/lerDerivativesResidual.audit.test.ts" name="group &gt; {i}: native witness"/>' for i in ids)
        xml+='<testcase classname="tests/lerDerivativesResidual.audit.test.ts" name="group &gt; DV-L-01: wrong suite"/><testcase classname="tests/lerDerivativesResidual.audit.test.ts" name="decimal roundtrip control"/></testsuite>'
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml";path.write_text(xml)
            mapped,other=observations(path,ids+["DV-L-01"],"LER")
        self.assertTrue(all(row_state(mapped[i])=="REVIEW_TEST_OK" for i in ids))
        self.assertTrue(all(mapped[i][0]["channel"]=="native_engine_call" and mapped[i][0]["layer"]=="engine" for i in ids))
        self.assertEqual(row_state(mapped["DV-L-01"]),"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(len(other),2)

    def test_ler_integral_family_exact_native_scope(self):
        ids=[f"IT-{family}-{n:02d}" for family,limit in (("L",12),("E",15),("R",15)) for n in range(1,limit+1)]
        xml="<testsuite>"+"".join(f'<testcase classname="tests/lerIntegralFamilies.audit.test.ts" name="group &gt; {i}: native witness"/>' for i in ids)
        xml+='<testcase classname="tests/lerIntegralFamilies.audit.test.ts" name="group &gt; IT-M-01: wrong family"/><testcase classname="tests/lerIntegralFamilies.audit.test.ts" name="parameter condition control"/><testcase classname="unreviewed/lerIntegralFamilies.audit.test.ts" name="IT-M-02: wrong suite"/></testsuite>'
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml";path.write_text(xml)
            mapped,other=observations(path,ids+["IT-M-01","IT-M-02"],"LER")
        self.assertTrue(all(row_state(mapped[i])=="REVIEW_TEST_OK" for i in ids))
        self.assertTrue(all(mapped[i][0]["channel"]=="native_engine_call" and mapped[i][0]["layer"]=="engine" for i in ids))
        for i in ("IT-M-01","IT-M-02"):
            self.assertEqual(row_state(mapped[i]),"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(len(other),3)

    def test_ler_mixed_trig_integral_exact_native_scope(self):
        ids=[f"IT-{family}-{n:02d}" for family,limit in (("M",10),("T",12)) for n in range(1,limit+1)]
        xml="<testsuite>"+"".join(f'<testcase classname="tests/lerIntegralMixedTrig.audit.test.ts" name="group &gt; {i}: native witness"/>' for i in ids)
        xml+='<testcase classname="tests/lerIntegralMixedTrig.audit.test.ts" name="group &gt; IT-L-01: wrong family"/><testcase classname="unreviewed/lerIntegralMixedTrig.audit.test.ts" name="IT-L-02: wrong suite"/></testsuite>'
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml";path.write_text(xml)
            mapped,other=observations(path,ids+["IT-L-01","IT-L-02"],"LER")
        self.assertTrue(all(row_state(mapped[i])=="REVIEW_TEST_OK" for i in ids))
        self.assertTrue(all(mapped[i][0]["channel"]=="native_engine_call" and mapped[i][0]["layer"]=="engine" for i in ids))
        for i in ("IT-L-01","IT-L-02"):
            self.assertEqual(row_state(mapped[i]),"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(len(other),2)

    def test_ler_new_limit_and_definite_scope(self):
        from batch_v2 import LER_MANIFEST
        groups={
            "tests/lerRobustScalar.audit.test.ts": ["RN-01","RN-02","RN-03","RN-04","RN-05","RN-06","RN-07","RN-08","RN-09","RN-10","RN-11","RN-12"],
            "tests/lerDomainResidual.audit.test.ts": ["CL-09","CL-10","CL-11","CL-12","CL-13","CL-14","CL-15","CL-16","CL-17","CL-18","CL-19","CL-20","CL-21","CL-22"],
            "tests/lerRealIdentityTaylor.audit.test.ts": ["SP-01","SP-02","SP-03","SP-04","SP-05","SP-06","SP-07","SP-08","SP-09","SP-10","SP-11","SP-19","SP-20","SP-21"],
            "tests/lerInfiniteSeries.audit.test.ts": ["SP-12","SP-13","SP-14","SP-15","SP-16","SP-17","SP-18"],
            "tests/lerParametricDefinite.audit.test.ts": ["ID-E-06","ID-E-07","ID-M-14","ID-R-14","ID-R-15"],
            "tests/lerDivergentIntegrals.audit.test.ts": ["CL-01","CL-02","CL-03","CL-04","CL-05","CL-06","CL-07","CL-08"],
            "tests/lerDefiniteResidual.audit.test.ts": ["ID-E-04","ID-E-05","ID-E-08","ID-E-09","ID-E-10","ID-E-12","ID-E-13","ID-E-14","ID-E-15","ID-E-16","ID-L-12","ID-M-01","ID-M-02","ID-M-03","ID-M-04","ID-M-05","ID-M-06","ID-M-07","ID-M-08","ID-M-09","ID-M-10","ID-M-11","ID-M-12","ID-M-13","ID-M-15","ID-M-16","ID-M-17","ID-M-18","ID-M-19","ID-M-20","ID-R-12","ID-R-13","ID-R-16","ID-R-17","ID-R-18","ID-R-19","ID-R-20","ID-R-21"],
            "tests/lerParametricLimits.audit.test.ts": ["LM-E-02","LM-E-05","LM-M-03","LM-M-10","LM-M-11","LM-M-15","LM-M-16"],
            "tests/lerDefiniteFinite.audit.test.ts": [f"ID-L-{i:02d}" for i in [*range(1,12),13]]+[f"ID-E-{i:02d}" for i in (1,2,3,11,17,18)]+[f"ID-R-{i:02d}" for i in range(1,12)],
        }
        for suite,ids in groups.items():
            self.assertEqual(set(LER_MANIFEST[suite]),set(ids))
        ids=[i for group in groups.values() for i in group]
        xml="<testsuite>"+"".join(f'<testcase classname="{suite}" name="group &gt; {i}: native witness"/>' for suite,group in groups.items() for i in group)
        xml+='<testcase classname="tests/lerParametricLimits.audit.test.ts" name="ID-L-01: wrong suite"/><testcase classname="tests/lerDefiniteFinite.audit.test.ts" name="ID-L-12: outside manifest"/><testcase classname="unreviewed/lerParametricLimits.audit.test.ts" name="LM-E-02: wrong directory"/><testcase classname="tests/lerDivergentIntegrals.audit.test.ts" name="CL-09: outside manifest"/><testcase classname="tests/lerParametricDefinite.audit.test.ts" name="CL-01: wrong suite"/><testcase classname="tests/lerInfiniteSeries.audit.test.ts" name="SP-19: outside manifest"/><testcase classname="tests/lerParametricDefinite.audit.test.ts" name="SP-12: wrong suite"/><testcase classname="tests/lerRealIdentityTaylor.audit.test.ts" name="SP-12: wrong family"/><testcase classname="tests/lerRealIdentityTaylor.audit.test.ts" name="CL-09: outside manifest"/><testcase classname="tests/lerDomainResidual.audit.test.ts" name="CL-01: wrong suite"/><testcase classname="tests/lerDomainResidual.audit.test.ts" name="RN-01: outside manifest"/><testcase classname="tests/lerRobustScalar.audit.test.ts" name="DV-E-11: outside manifest"/><testcase classname="tests/lerRobustScalar.audit.test.ts" name="CL-09: wrong suite"/></testsuite>'
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"report.xml"; path.write_text(xml)
            result=report(ROOT,path,"lite","sha","run","1",0,"LER")
        by={r["id"]:r for r in result["rows"]}
        self.assertTrue(all(by[i]["observation"]=="REVIEW_TEST_OK" for i in ids))
        self.assertEqual(by["ID-L-12"]["observation"],"REVIEW_TEST_OK")
        self.assertEqual(by["CL-09"]["observation"],"REVIEW_TEST_OK")
        self.assertEqual(by["SP-19"]["observation"],"REVIEW_TEST_OK")
        self.assertEqual(by["CL-09"]["observation"],"REVIEW_TEST_OK")
        self.assertEqual(by["RN-01"]["observation"],"REVIEW_TEST_OK")
        self.assertEqual(by["DV-E-11"]["observation"],"REVIEW_NO_MAPPED_TEST")
        self.assertEqual(len(result["unmapped_tests"]),13)
        self.assertEqual(result["certification_pass_count"],0)

if __name__=="__main__":
    unittest.main()
