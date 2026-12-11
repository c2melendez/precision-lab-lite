"""MV153, TR324 and LER frozen-source checks and per-ID observations, never PASS."""
import argparse
import gzip
import hashlib
import json
import re
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
COUNTS = dict(A=25,B=22,C=19,D=17,E=12,F=17,G=22,H=12,J=7)
ID_RE = re.compile(r"(?<![A-Za-z0-9])MV[-_]([A-HJ])[-_](\d{2})(?![A-Za-z0-9])", re.I)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def sources(root):
    base = root / "qa/certification/legacy_sources"
    manifest = json.loads((base/"MANIFEST.json").read_text(encoding="utf-8"))
    expected = {"IN625","IN309","AS114","AS229","TR324","LER","MV153","EDCX","GR519"}
    if len(manifest)!=9 or {r["key"] for r in manifest}!=expected:
        raise ValueError("unexpected source inventory")
    result = {}
    for item in manifest:
        name = item["canonical_gz"]
        if Path(name).name!=name:
            raise ValueError("invalid source path")
        raw = gzip.decompress((base/name).read_bytes())
        if sha(raw)!=item["sha256_raw"] or len(raw)!=item["bytes_raw"]:
            raise ValueError("source mismatch: "+name)
        result[item["key"]] = {"file":name,"sha256":sha(raw),"bytes":len(raw)}
    return result

def fixture(root):
    data = (root/"qa/certification/matrices_ejecutables.jsonl").read_bytes()
    rows = [json.loads(line) for line in data.decode("utf-8-sig").splitlines() if line.strip()]
    expected = {f"MV-{s}-{i:02d}" for s,n in COUNTS.items() for i in range(1,n+1)}
    if len(rows)!=153 or {r["id"] for r in rows}!=expected:
        raise ValueError("missing or duplicate MV153 IDs")
    for r in rows:
        if r["seccion"]!=r["id"].split("-")[1] or not r["entrada"] or not r["esperado"]:
            raise ValueError("invalid row: "+r["id"])
    return rows, sha(data)

TR_ID = re.compile(r"(?<![A-Za-z0-9])(?:TRIG[-_])?((?:EV|EC|IN|LM|DV|IT|ID|CL|GR)[-_](?:(?:HI|D|I|H)[-_]?)?\d{2})(?![A-Za-z0-9])", re.I)
TR_ROW = re.compile(r"^\s*\|\s*`?([A-Z]{2}(?:-[A-Z]{1,3})?-\d{2})`?\s*\|")

def trig_fixture(root):
    path = root / "qa/certification/legacy_sources/ejercicios_trigonometria.md.gz"
    raw = gzip.decompress(path.read_bytes())
    rows = []
    for line in raw.decode("utf-8-sig").splitlines():
        match = TR_ROW.match(line)
        if match:
            case = match.group(1)
            rows.append({"id":case,"operacion":case.rsplit("-",1)[0],
                         "source_row":line})
    if len(rows)!=324 or len({r["id"] for r in rows})!=324:
        raise ValueError(f"TR324 source inventory mismatch: {len(rows)} rows, {len({r['id'] for r in rows})} unique")
    return rows,sha(raw)

# LER has its own namespace: identical short IDs in other matrices are
# not interchangeable. Only reviewed LER suites are eligible for attribution.
# Reviewed native suite-to-ID manifest. A same-named file elsewhere is not
# a witness, and an explicit ID outside its suite does not inherit attribution.
def ler_ids(prefix, count, excluded=()):
    return [f"{prefix}-{i:02d}" for i in range(1,count+1) if i not in excluded]

LER_MANIFEST = {
    "tests/lerFinalDerivatives.audit.test.ts": ["DV-E-11","DV-E-12","DV-L-14","DV-M-11","DV-M-12","DV-M-13","DV-M-14","DV-M-15","DV-R-09","DV-R-10","DV-R-11","DV-R-12","DV-R-13"],
    "tests/lerFinalLimitsSpecial.audit.test.ts": ["IT-S-01","IT-S-02","IT-S-03","IT-S-04","IT-S-05","IT-S-06","IT-S-07","LM-M-12","LM-M-13","LM-V-01","LM-V-02","LM-V-03","LM-V-04","LM-V-05","LM-V-06","LM-V-07","LM-V-08","LM-V-09"],
    "tests/lerRobustScalar.audit.test.ts": ["RN-01","RN-02","RN-03","RN-04","RN-05","RN-06","RN-07","RN-08","RN-09","RN-10","RN-11","RN-12"],
    "tests/lerDomainResidual.audit.test.ts": ["CL-09","CL-10","CL-11","CL-12","CL-13","CL-14","CL-15","CL-16","CL-17","CL-18","CL-19","CL-20","CL-21","CL-22"],
    "tests/lerRealIdentityTaylor.audit.test.ts": ["SP-01","SP-02","SP-03","SP-04","SP-05","SP-06","SP-07","SP-08","SP-09","SP-10","SP-11","SP-19","SP-20","SP-21"],
    "tests/lerInfiniteSeries.audit.test.ts": ["SP-12","SP-13","SP-14","SP-15","SP-16","SP-17","SP-18"],
    "tests/lerParametricDefinite.audit.test.ts": ["ID-E-06","ID-E-07","ID-M-14","ID-R-14","ID-R-15"],
    "tests/lerDivergentIntegrals.audit.test.ts": ["CL-01","CL-02","CL-03","CL-04","CL-05","CL-06","CL-07","CL-08"],
    "tests/lerDefiniteResidual.audit.test.ts": ["ID-E-04","ID-E-05","ID-E-08","ID-E-09","ID-E-10","ID-E-12","ID-E-13","ID-E-14","ID-E-15","ID-E-16","ID-L-12","ID-M-01","ID-M-02","ID-M-03","ID-M-04","ID-M-05","ID-M-06","ID-M-07","ID-M-08","ID-M-09","ID-M-10","ID-M-11","ID-M-12","ID-M-13","ID-M-15","ID-M-16","ID-M-17","ID-M-18","ID-M-19","ID-M-20","ID-R-12","ID-R-13","ID-R-16","ID-R-17","ID-R-18","ID-R-19","ID-R-20","ID-R-21"],
    "tests/lerParametricLimits.audit.test.ts": ["LM-E-02","LM-E-05","LM-M-03","LM-M-10","LM-M-11","LM-M-15","LM-M-16"],
    "tests/lerDefiniteFinite.audit.test.ts": ler_ids("ID-L",13,(12,))+["ID-E-%02d"%i for i in (1,2,3,11,17,18)]+ler_ids("ID-R",11),
    "tests/lerIntegralMixedTrig.audit.test.ts": ler_ids("IT-M",10)+ler_ids("IT-T",12),
    "tests/lerIntegralFamilies.audit.test.ts": ler_ids("IT-L",12)+ler_ids("IT-E",15)+ler_ids("IT-R",15),
    "tests/lerDerivativesResidual.audit.test.ts": ["DV-L-02","DV-E-02","DV-R-02","DV-R-06","DV-M-08","DV-T-13"],
    "tests/lerDerivativesMRT.audit.test.ts": ["DV-M-01","DV-M-02","DV-M-03","DV-M-04","DV-M-05","DV-M-06","DV-M-07","DV-M-09","DV-M-10","DV-R-01","DV-R-03","DV-R-04","DV-R-05","DV-R-07","DV-R-08","DV-T-01","DV-T-02","DV-T-03","DV-T-04","DV-T-05","DV-T-06","DV-T-07","DV-T-08","DV-T-09","DV-T-10","DV-T-11","DV-T-12","DV-T-14","DV-T-15"],
    "tests/lerDerivativesLE.audit.test.ts": ["DV-L-01","DV-L-03","DV-L-04","DV-L-05","DV-L-06","DV-L-07","DV-L-08","DV-L-09","DV-L-10","DV-L-11","DV-L-12","DV-L-13","DV-E-01","DV-E-03","DV-E-04","DV-E-05","DV-E-06","DV-E-07","DV-E-08","DV-E-09","DV-E-10"],
    "tests/trigonometryEvL01to14.audit.test.ts": ler_ids("EV-L",14),
    "tests/logExpEvE01to14.audit.test.ts": ler_ids("EV-E",14),
    "tests/logExpEvM01to13.audit.test.ts": ler_ids("EV-M",13),
    "tests/logExpEvT01to12.audit.test.ts": ler_ids("EV-T",12),
    "tests/radicalsEvR01to14.audit.test.ts": ler_ids("EV-R",14),
    "tests/logExpEcL01to03.audit.test.ts": ler_ids("EC-L",3),
    "tests/logExpEcL04to08.audit.test.ts": ["EC-L-04","EC-L-05","EC-L-08"],
    "tests/logExpEcLRemaining.audit.test.ts": ["EC-L-06","EC-L-07","EC-L-09","EC-L-10","EC-L-11","EC-L-12"],
    "tests/logExpEcE01to15.audit.test.ts": ler_ids("EC-E",15),
    "tests/logExpEcM01to14.audit.test.ts": (
        ler_ids("EC-M",18)+ler_ids("EC-R",11)+ler_ids("EC-T",12)
        +ler_ids("IN-L",9)+ler_ids("IN-E",10)+ler_ids("IN-R",9)
        +ler_ids("IN-M",9)+ler_ids("IN-T",7)
        +ler_ids("LM-L",15)+ler_ids("LM-E",17,(2,5))+ler_ids("LM-R",15)
        +["LM-M-%02d"%i for i in (1,2,6,7,8,9,17,18)]
        +["LM-T-%02d"%i for i in (1,2,3,5,7,16,17,20)]
        +["LM-M-%02d"%i for i in (4,5,14)]
        +["LM-T-%02d"%i for i in (4,6,8,9,10,11,12,13,14,15,18,19)]
    ),
}
LER_SUITES = {p.rsplit("/",1)[-1] for p in LER_MANIFEST}
LER_ROW = re.compile(r"^\s*\|\s*\x60?([A-Z]{2}(?:-[A-Z]{1,3})?-\d{2,3})\x60?\s*\|")
LER_ID = re.compile(r"(?<![A-Za-z0-9])([A-Z]{2}(?:-[A-Z]{1,3})?-\d{2,3})(?![A-Za-z0-9])")

def ler_fixture(root):
    path = root / "qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz"
    raw = gzip.decompress(path.read_bytes())
    rows = []
    for line in raw.decode("utf-8-sig").splitlines():
        match = LER_ROW.match(line)
        if match:
            case = match.group(1)
            rows.append({"id":case,"operacion":case.rsplit("-",1)[0],
                         "source_row":line})
    if len(rows)!=540 or len({r["id"] for r in rows})!=540:
        raise ValueError(f"LER source inventory mismatch: {len(rows)} rows, {len({r['id'] for r in rows})} unique")
    declared = [i for suite in LER_MANIFEST.values() for i in suite]
    if len(declared)!=len(set(declared)) or not set(declared)<={r["id"] for r in rows}:
        raise ValueError("invalid LER witness manifest: duplicate or unknown ID")
    return rows,sha(raw)

def ler_matches(case, leaf, ids):
    classname = case.get("classname", "").replace("\\", "/")
    # Vitest may emit a relative path or a bare filename. The latter maps
    # only to the exact reviewed tests/ path; reject other directories.
    if "/" not in classname:
        classname = "tests/" + classname
    allowed = LER_MANIFEST.get(classname,set())
    if not allowed:
        return set()
    if re.search(r"\d{2,3}(?:_to_|_through_|\.{2}|–|—|\s+to\s+)\d{2,3}", leaf, re.I):
        return set()
    direct = {m.group(1) for m in LER_ID.finditer(leaf)}
    return direct if len(direct)==1 and direct <= set(allowed) and direct <= set(ids) else set()

def trig_matches(name, ids):
    # Normalize only explicit IDs. Never expand ranges or infer from filenames.
    result=set()
    for m in TR_ID.finditer(name):
        token=m.group(1).upper().replace("_","-")
        token=re.sub(r"([A-Z])(\d{2})$",r"\1-\2",token)
        if token in ids:
            result.add(token)
    return result

def trig_context(case, leaf, ids):
    """Candidate attribution only; a single-case suite is not an acceptance oracle."""
    # Batch ranges in Python leaf names are not single-case evidence.
    # Preserve individual pytest parameters with an explicit ID.
    if re.search(r"\d{2}(?:_to_|_through_|\.{2}|–|—)\d{2}", leaf, re.I):
        direct = set()
    else:
        direct = trig_matches(leaf, ids)
    name = case.get("name", "")
    classname = case.get("classname", "")
    # Only exact, single-case suite filenames; never expand a range or batch.
    match = re.fullmatch(r"(?:tests[/.])?(?:test_trigonometry_|trigonometry)(EV|EC|IN|LM|DV|IT|ID|CL|GR)[_-]?(HI|D|I|H)?[_-]?(\d{2})(?:_matrix_latex|\.audit\.test\.ts)?", classname, re.I)
    suite = set()
    if match:
        candidate = "-".join(v.upper() for v in match.groups() if v)
        if candidate in ids:
            suite.add(candidate)
    if " > " in name:
        group = name.rsplit(" > ",1)[0]
        # Range summaries (including abbreviated endpoints) are not unique.
        if not re.search(r"\.\.|through|to\d|–|—|\bto\b",group,re.I):
            suite |= trig_matches(group, ids)
    if direct:
        # A single-case context cannot silently contradict the explicit ID.
        if len(suite)==1 and direct!=suite:
            return set(), "conflicting_case_identity"
        return direct, "explicit_leaf"
    return suite, "single_case_context"

def product_is_vitest(case):
    return case.get("classname", "").endswith(".audit.test.ts")

def observations(xml, ids, matrix='MV153'):
    mapped = {i:[] for i in ids}
    unmapped = []
    for case in ET.parse(xml).iter("testcase"):
        name = case.get("name","")
        leaf = name.rsplit(" > ",1)[-1] if product_is_vitest(case) else name
        basis = "explicit_leaf"
        if matrix == "TR324":
            matches,basis = trig_context(case,leaf,mapped)
        elif matrix == "LER":
            matches = ler_matches(case,leaf,mapped)
            basis = "reviewed_native_manifest"
        else:
            matches = {f"MV-{m[0].upper()}-{m[1]}" for m in ID_RE.findall(leaf)}
        # Presence-only checks are not execution of the mathematical case.
        if matrix in ("TR324", "LER") and re.search(r"matrix contains|source[_ ]row|source integrity|source.*present|anchors? .*?(?:row|matrix|oracle|equation)|^test_source(?:$|_row$)|^test_original_row$|source[_ ]anchor|official row documents|official .*? row exists", leaf, re.I):
            matches = set()
        status = ("FAIL_OBSERVED" if case.find("failure") is not None or case.find("error") is not None
                  else "SKIPPED_OBSERVED" if case.find("skipped") is not None
                  else "TEST_OK_OBSERVED")
        # A source-declared non-elementary outcome is a separate reviewable
        # negative witness, never an elementary primitive or automatic PASS.
        classname = case.get("classname","").replace("\\","/")
        special_suite = classname in ("tests/lerFinalLimitsSpecial.audit.test.ts","lerFinalLimitsSpecial.audit.test.ts")
        worker_channel = "[worker-channel]" in leaf
        if worker_channel and not (matrix == "LER" and special_suite and
                len(matches)==1 and matches <= {f"IT-S-{n:02d}" for n in range(1,8)}):
            matches = set()
        source_declared = "[source-declared-non-elementary]" in leaf
        if source_declared and not (matrix == "LER" and matches in ({"IT-S-06"},{"IT-S-07"}) and
                special_suite):
            matches = set()
        # Only explicit capability-negative naming is classified as such.
        # Required domain rejection is a different, valid contract witness.
        role = ("capability_negative" if re.search(r"\[capability-negative\]|capability_unsupported", leaf, re.I)
                else "contract_negative" if source_declared and matches or re.search(r"domain[_ ]error|out[_ -]of[_ -]domain|outside the real domain", leaf, re.I)
                else "unclassified")
        if matrix in ("TR324", "LER") and role == "capability_negative" and status == "TEST_OK_OBSERVED":
            status = "CAPABILITY_NEGATIVE_OBSERVED"
        item = {"name":name,"classname":case.get("classname",""),"status":status,"seconds":case.get("time",""),"mapping_basis":basis}
        if matrix in ("TR324", "LER"):
            item["evidence_role"] = role
        if matrix == "LER" and matches:
            item["channel"] = "native_worker_call" if worker_channel else "native_engine_call"
            item["layer"] = "engine"
            item["oracle_scope"] = "reviewed_test_assertions_not_adjudicated"
        if len(matches)==1 and next(iter(matches)) in mapped:
            mapped[next(iter(matches))].append(item)
        else:
            unmapped.append(item)
    if matrix in ("LER", "TR324", "MV153"):
        for items in mapped.values():
            keys = [(i["classname"],i["name"]) for i in items]
            if len(keys)!=len(set(keys)):
                for i in items:
                    if i["status"] != "FAIL_OBSERVED":
                        i["status"]="AMBIGUOUS_DUPLICATE_OBSERVED"
    return mapped, unmapped

def row_state(items):
    states = {i["status"] for i in items}
    if "FAIL_OBSERVED" in states:
        return "FAIL_OBSERVED"
    if "AMBIGUOUS_DUPLICATE_OBSERVED" in states:
        return "REVIEW_DUPLICATE"
    if "SKIPPED_OBSERVED" in states:
        return "REVIEW_SKIPPED"
    if "CAPABILITY_NEGATIVE_OBSERVED" in states:
        return "REVIEW_CAPABILITY_NEGATIVE"
    if states=={"TEST_OK_OBSERVED"}:
        return "REVIEW_CONTEXT_ONLY" if all(i.get("mapping_basis")=="single_case_context" for i in items) else "REVIEW_TEST_OK"
    return "REVIEW_NO_MAPPED_TEST"

def report(root, xml, product, commit, run, attempt, exit_code, matrix='MV153'):
    verified = sources(root)
    rows,digest = {"TR324":trig_fixture,"LER":ler_fixture,"MV153":fixture}[matrix](root)
    mapped,unmapped = observations(xml,[r["id"] for r in rows],matrix)
    records = []
    for r in rows:
        items = mapped[r["id"]]
        records.append({"matrix":matrix,"id":r["id"],"family":r["operacion"],
                        "source_sha256":verified[matrix]["sha256"],
                        "fixture_row_sha256":sha(json.dumps(r,sort_keys=True,ensure_ascii=False).encode()),
                        "observation":row_state(items),"certification":"REVIEW","tests":items})
    return {"schema":"certification-observation-v2","product":product,"matrix":matrix,"sha":commit,
            "run":run,"attempt":attempt,"test_exit_code":exit_code,"fixture_sha256":digest,
            "junit_sha256":sha(Path(xml).read_bytes()),"sources":verified,
            **({"mapping_sha256":sha(json.dumps(LER_MANIFEST,sort_keys=True).encode())} if matrix=="LER" else {}),
            "counts":dict(Counter(r["observation"] for r in records)),
            "certification_pass_count":0,"rows":records,"unmapped_tests":unmapped,
            "limitations":["JUnit observations only; independent acceptance and channels not established",
                           "Missing ID mapping or skipped tests remain REVIEW"]}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--matrix",choices=["MV153","TR324","LER"],default="MV153")
    p.add_argument("--product",choices=["lite","plus"],required=True)
    p.add_argument("--xml",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    p.add_argument("--sha",required=True)
    p.add_argument("--run",required=True)
    p.add_argument("--attempt",required=True)
    p.add_argument("--exit-code",type=int,required=True)
    a=p.parse_args()
    result=report(ROOT,a.xml,a.product,a.sha,a.run,a.attempt,a.exit_code,a.matrix)
    a.output.write_text(json.dumps(result,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    print(json.dumps(result["counts"],sort_keys=True))
    return int(bool(a.exit_code or result["counts"].get("FAIL_OBSERVED") or result["counts"].get("REVIEW_DUPLICATE")))

if __name__=="__main__":
    raise SystemExit(main())
