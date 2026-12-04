"""Reconcile explicit historical scopes with original Git objects and raw logs.
No generated acceptance specifications, current PASS or reuse decisions.
"""
import argparse
import base64
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import subprocess
from historical_authority_audit import source_index, sha

HEX40=r"(?<![0-9a-f])[0-9a-f]{40}(?![0-9a-f])"
RUN=re.compile(r"https://github\.com/c2melendez/precision-lab-(lite|plus)/actions/runs/(\d+)")
STATUS=re.compile(r"^\s*\*\*Estado:\s*PASS_SCOPED\b",re.I)
TEST=re.compile(r"(?<![\w/])((?:backend/)?tests/[\w./-]+\.(?:py|ts))\b")
TITLE={
    "AS114":re.compile(r"^#\s+Algebra114\s+(AS-[A-Z]+-\d{2})\b"),
    "AS229":re.compile(r"^#\s+Algebra229\s+(AS-[A-Z]+-\d{2})\b"),
    "TR324":re.compile(r"^#\s+Acta de aceptación\s+—\s+TRIG-([A-Z]+(?:-[A-Z]+)?-\d{2})\s*$"),
}
MATRIX_SOURCE={
    "AS114":"qa/certification/algebra114_source.md",
    "AS229":"qa/certification/legacy_sources/matriz_algebra_simbolica.md.gz",
    "TR324":"qa/certification/legacy_sources/ejercicios_trigonometria.md.gz",
}

def candidate(doc,product,rows):
    lines=doc["text"].splitlines()
    status=[(i,line) for i,line in enumerate(lines,1) if STATUS.match(line)]
    if len(status)!=1:
        return None,"NO_SINGLE_SCOPED_DECLARATION"
    match=[(matrix,m.group(1)) for matrix,pattern in TITLE.items() if (m:=pattern.match(lines[0]))]
    if len(match)!=1 or match[0] not in rows:
        return None,"UNRESOLVED_SOURCE_NAMESPACE"
    matrix,id_=match[0]
    declaration=status[0][1].split("**")[1]
    bilateral="bilateral" in declaration.lower()
    if bilateral:
        sections=[i for i,line in enumerate(lines) if re.fullmatch(r"##\s+(?:Evidencia\s+)?"+product,r""+line,re.I)]
        if len(sections)!=1:
            return None,"MISSING_EXPLICIT_PRODUCT_SECTION"
        start=sections[0]+1
        end=next((i for i in range(start,len(lines)) if lines[i].startswith("## ")),len(lines))
        part=lines[start:end]
    else:
        if not re.search(r"\b"+product+r"\b",declaration,re.I) or re.search(r"\b"+("plus" if product=="lite" else "lite")+r"\b",declaration,re.I):
            return None,"FOREIGN_OR_AMBIGUOUS_PRODUCT"
        start=0
        part=lines
    technical=[]
    for i,line in enumerate(part,start+1):
        if re.search(r"\bSHA (?:técnico(?: probado)?|de prueba)\s*:",line,re.I):
            hashes=re.findall(HEX40,line)
            if len(hashes)==1:
                technical.append((i,hashes[0]))
    if len(technical)!=1:
        return None,"NO_EXACT_TECHNICAL_SHA"
    tests=sorted(set(t for line in part for t in TEST.findall(line)))
    if len(tests)!=1:
        return None,"NO_SINGLE_EXACT_TEST_PATH"
    test=tests[0]
    declared_test=[]
    for line in part:
        if (test in line and re.search(r"\bblob\b",line,re.I)) or re.search(r"\bBlob (?:final )?del test\s*:",line,re.I):
            declared_test.extend(re.findall(HEX40,line))
    declared_test=sorted(set(declared_test))
    if len(declared_test)>1:
        return None,"CONFLICTING_DECLARED_TEST_BLOB"
    runs=[{"run":int(run),"line":i,"text":line} for i,line in enumerate(part,start+1) for owner,run in RUN.findall(line) if owner==product]
    if not runs:
        return None,"NO_LOCAL_RUN"
    source=MATRIX_SOURCE[matrix]
    if source not in doc["text"]:
        return None,"SOURCE_PATH_NOT_DECLARED"
    sd,rd=rows[(matrix,id_)]
    return {"matrix":matrix,"id":id_,"product":product,"source_sha256":sd,"row_sha256":rd,
            "document":doc["path"],"document_sha256":doc["sha256"],"decision_line":status[0][0],
            "historical_declaration":status[0][1],"technical_sha":technical[0][1],
            "technical_line":technical[0][0],"source_path":source,"test_path":test,
            "declared_test_blob":declared_test[0] if declared_test else None,
            "run_references":runs,"authority":"HISTORICAL_SCOPE_REVIEW_ONLY","current_acceptance":None},None

class Provider:
    def __init__(self, product):
        self.repo="c2melendez/precision-lab-"+product
        self.cache={}
    def api(self,path,raw=False):
        if path not in self.cache:
            p=subprocess.run(["gh","api",f"repos/{self.repo}/{path}"],capture_output=True,timeout=45)
            if p.returncode:
                self.cache[path]=None
            else:
                self.cache[path]=p.stdout if raw else json.loads(p.stdout)
        return self.cache[path]
    def blob(self,path,ref):
        a=self.api(f"contents/{path}?ref={ref}")
        if not a or a.get("type")!="file":
            return None
        data=base64.b64decode(a["content"]) if a.get("encoding")=="base64" else None
        if data is None:
            return None
        digest=hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()
        if digest!=a["sha"]:
            raise ValueError("Git blob mismatch")
        return {"blob":digest,"sha256":sha(data),"bytes":len(data)},data

def exact_log_witness(raw, test, product):
    # Count only actual test result lines, not shell commands or quoted plans.
    lines=raw.decode("utf-8",errors="replace").splitlines()
    ansi=re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")
    result=[]
    relative=test.removeprefix("backend/") if product=="plus" else test
    for line in lines:
        s=ansi.sub("",line)
        s=re.sub(r"^\d{4}-\d\d-\d\dT\S+\s+","",s)
        if product=="lite":
            ok=bool(re.match(r"^\s*[✓✔]\s+"+re.escape(relative)+r"\s+\(\s*[1-9]\d*\s+tests?\s*\)",s))
        else:
            ok=bool(re.match(r"^\s*"+re.escape(relative)+r"::\S+\s+PASSED(?:\s|$)",s))
        if ok:
            result.append(s)
    return result

def reconcile(root, report, current_ref):
    product=report["product"]
    _,rows=source_index(root)
    api=Provider(product)
    out=[]
    deferred=[]
    for doc in report["documents"]:
        raw=(root/doc["path"]).read_bytes()
        if sha(raw)!=doc["sha256"]:
            raise ValueError("document drift")
        body=raw.decode("utf-8-sig")
        if not any(STATUS.match(line) for line in body.splitlines()):
            continue
        c,why=candidate({**doc,"text":body},product,rows)
        if not c:
            deferred.append({"path":doc["path"],"reason":why})
            continue
        test=api.blob(c["test_path"],c["technical_sha"])
        source=api.blob(c["source_path"],c["technical_sha"])
        c["historical_test"]=test[0] if test else None
        c["historical_source"]=source[0] if source else None
        c["declared_test_blob_matches"]=(test[0]["blob"]==c["declared_test_blob"]) if test and c["declared_test_blob"] else None
        current=api.blob(c["test_path"],current_ref)
        c["current_test"]=current[0] if current else None
        c["test_blob_unchanged"]=bool(test and current and test[0]["blob"]==current[0]["blob"])
        # Verify exact frozen source row on original source, not merely path.
        c["historical_row_matches"]=False
        if source:
            from source_census import scan_text
            import gzip
            raw_source=gzip.decompress(source[1]) if c["source_path"].endswith(".gz") else source[1]
            matches=[r for r in scan_text(raw_source.decode("utf-8-sig")) if r["id"]==c["id"] and not r["recording_example"]]
            c["historical_row_matches"]=len(matches)==1 and matches[0]["row_sha256"]==c["row_sha256"]
        witnesses=[]
        for ref in c["run_references"]:
            data=api.api(f"actions/runs/{ref['run']}")
            if not data:
                ref["provider_status"]="UNAVAILABLE"
                continue
            ref["provider"]={k:data.get(k) for k in ("id","head_sha","status","conclusion","run_attempt","event","name")}
            exact=data.get("head_sha")==c["technical_sha"] and data.get("run_attempt")==1 and data.get("status")=="completed" and data.get("conclusion")=="success"
            if not exact or "Cumulative Certification Gate" not in data.get("name",""):
                continue
            jobs=api.api(f"actions/runs/{ref['run']}/attempts/1/jobs?per_page=100")
            for j in (jobs or {}).get("jobs",[]):
                if j.get("conclusion")!="success":
                    continue
                step="Backend regression" if product=="plus" else "Unit and parity regression"
                # Historical job step wording varies; identify actual unit/regression step.
                steps=[s["name"] for s in j.get("steps",[]) if s.get("status")=="completed" and s.get("conclusion")=="success" and re.search(r"unit.*parity|backend regression",s["name"],re.I)]
                if not steps:
                    continue
                rawlog=api.api(f"actions/jobs/{j['id']}/logs",raw=True)
                if rawlog is None:
                    witnesses.append({"run":ref["run"],"job":j["id"],"status":"LOG_UNAVAILABLE","steps":steps})
                    continue
                actual=exact_log_witness(rawlog,c["test_path"],product)
                witnesses.append({"run":ref["run"],"job":j["id"],"status":"EXACT_TEST_RESULT_LINE" if actual else "NO_EXACT_TEST_RESULT_LINE",
                                  "steps":steps,"log_sha256":sha(rawlog),"lines":actual})
        c["historical_log_witnesses"]=witnesses
        c["historical_test_log_verified"]=any(w["status"]=="EXACT_TEST_RESULT_LINE" for w in witnesses)
        c["historical_identity_reviewable"]=bool(test and source and c["historical_row_matches"] and c["historical_test_log_verified"] and c["declared_test_blob_matches"] is not False)
        out.append(c)
    counts=Counter((c["matrix"],c["id"]) for c in out)
    return {"schema":"sci-historical-native-anchor-v1","authority":"HISTORICAL_REVIEW_ONLY_NO_PASS_NO_REUSE","product":product,
            "current_checkout":current_ref,"historical_audit_checkout":report["checkout"],
            "candidates":out,"deferred":deferred,"unique_cases":len(counts),"provider_queries":len(api.cache),
            "identity_reviewable":sum(c["historical_identity_reviewable"] for c in out),
            "exact_test_log":sum(c["historical_test_log_verified"] for c in out),
            "source_row_match":sum(c["historical_row_matches"] for c in out),
            "test_blob_unchanged":sum(c["test_blob_unchanged"] for c in out),
            "current_contractual_acceptance":None}

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("root",type=Path)
    p.add_argument("report",type=Path)
    p.add_argument("current_ref")
    p.add_argument("output",type=Path)
    a=p.parse_args()
    r=reconcile(a.root,json.loads(a.report.read_text()),a.current_ref)
    a.output.write_text(json.dumps(r,ensure_ascii=False,indent=2,sort_keys=True)+"\n")
    print(json.dumps({k:v for k,v in r.items() if k not in {"candidates","deferred"}},sort_keys=True))
