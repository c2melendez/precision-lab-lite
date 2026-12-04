"""Read-only historical authority references, never a specification or PASS."""
import argparse
from collections import Counter, defaultdict
import gzip
import hashlib
import json
from pathlib import Path
import re
import subprocess
from source_census import scan_text, sources, census

TOKEN = re.compile(r"(?<![A-Za-z0-9_-])([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d{2,3})(?![A-Za-z0-9_-])")
GATE = re.compile(r"\b(?:S(?:19|25)|SG28|DIST(?:-0[1-8])?|EV-D-01|H2)\b")
DECISION = re.compile(r"\b(?:PASS_SCOPED|DOC_PASS|PASS|FAIL|REVIEW|BLOCKED|OPEN|NOT_APPLICABLE|INCONCLUSIVE)\b",re.I)
AUTHORITY = re.compile(r"autoridad|responsable|aprobaci[oó]n|aprobado|decisi[oó]n|criterios? de aceptaci[oó]n|requisitos? obligatorios?|regla de cierre|gates? obligatorios?",re.I)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def source_index(root):
    found=defaultdict(set)
    row_info={}
    for matrix,meta in sources(root).items():
        raw=gzip.decompress((root/"qa/certification/legacy_sources"/meta["file"]).read_bytes())
        for row in scan_text(raw.decode("utf-8-sig")):
            if row["recording_example"]:
                continue
            found[row["id"]].add(matrix)
            row_info[(matrix,row["id"])]=(meta["sha256"],row["row_sha256"])
    return found,row_info

def inspect_document(path, raw, index):
    lines=raw.decode("utf-8-sig").splitlines()
    mentions=[]
    context=[]
    for n,line in enumerate(lines,1):
        tokens=sorted(set(TOKEN.findall(line))&set(index))
        gates=sorted(set(GATE.findall(line)))
        decision=sorted(set(DECISION.findall(line)))
        authority=bool(AUTHORITY.search(line))
        if tokens:
            for id_ in tokens:
                matrices=sorted(index[id_])
                mentions.append({"id":id_,"line":n,"matrices":matrices,
                    "classification":"UNIQUE_SOURCE_REFERENCE_ONLY" if len(matrices)==1 else "AMBIGUOUS_MATRIX_REFERENCE",
                    "line_sha256":sha(line.encode()),"text":line})
        if gates or decision or authority:
            context.append({"line":n,"line_sha256":sha(line.encode()),"text":line,
                            "gate_tokens":gates,"decision_tokens":decision,"authority_language":authority})
    return {"path":path,"sha256":sha(raw),"lines":len(lines),"mentions":mentions,
            "context":context,"authority":"HISTORICAL_REFERENCE_ONLY_NOT_ACCEPTANCE"}

def audit(root, local=False):
    inventory=census(root,use_native_manifest=local)
    index,rows=source_index(root)
    assert len(rows)==inventory["candidate_case_rows"]==3451
    tracked=subprocess.check_output(["git","-C",str(root),"ls-files","-z","qa/certification"],text=True).split("\0")
    paths=sorted(p for p in tracked if p and Path(p).match("*ACCEPTANCE*.md"))
    docs=[]
    unresolved=[]
    refs=defaultdict(list)
    for rel in paths:
        path=root/rel
        if not path.resolve().is_relative_to((root/"qa/certification").resolve()) or path.is_symlink():
            unresolved.append({"path":rel,"reason":"unsafe_path"})
            continue
        raw=path.read_bytes()
        try:
            doc=inspect_document(rel,raw,index)
        except UnicodeError:
            unresolved.append({"path":rel,"reason":"unreadable_utf8"})
            continue
        docs.append(doc)
        for m in doc["mentions"]:
            if len(m["matrices"])==1:
                refs[(m["matrices"][0],m["id"])].append({"path":rel,"document_sha256":doc["sha256"],"line":m["line"],"line_sha256":m["line_sha256"]})
    queue=[]
    for (matrix,id_),(source,row) in sorted(rows.items()):
        witnesses=refs.get((matrix,id_),[])
        queue.append({"matrix":matrix,"id":id_,"source_sha256":source,"row_sha256":row,
                      "references":witnesses,"status":"REVIEW_HISTORICAL_REFERENCE" if witnesses else "NO_UNAMBIGUOUS_REFERENCE"})
    counts=Counter(x["status"] for x in queue)
    return {"schema":"sci-historical-authority-audit-v1","authority":"REVIEW_ONLY_NO_PASS_NO_NEW_CONTRACT",
            "product":inventory["product"],"checkout":subprocess.check_output(["git","-C",str(root),"rev-parse","HEAD"],text=True).strip(),
            "source_cohort":inventory["candidate_cohort_sha256"],"documents_expected":len(paths),
            "documents_read":len(docs),"unresolved":unresolved,"documents":docs,
            "source_cases":len(queue),"counts":dict(counts),"queue":queue,
            "ambiguous_mentions":sum(m["classification"]=="AMBIGUOUS_MATRIX_REFERENCE" for d in docs for m in d["mentions"]),
            "documents_with_authority_language":sum(any(x["authority_language"] for x in d["context"]) for d in docs),
            "structured_specifications":len(inventory["local_authority_inventory"]["structured_specifications"]),
            "contractual_denominator":None,"contractual_pass_count":None}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("target",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--local",action="store_true")
    a=p.parse_args()
    result=audit(a.target.resolve(),a.local)
    a.output.write_text(json.dumps(result,ensure_ascii=False,sort_keys=True,indent=2)+"\n")
    print(json.dumps({k:v for k,v in result.items() if k not in {"documents","queue"}},sort_keys=True))
    if result["unresolved"] or result["documents_expected"]!=result["documents_read"]:
        raise SystemExit(1)
if __name__=="__main__":
    main()
