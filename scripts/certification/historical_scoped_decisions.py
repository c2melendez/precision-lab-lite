"""Extract explicitly scoped historical decisions, not current acceptance specs."""
import json
import re
from pathlib import Path
import sys
from collections import Counter
from historical_authority_audit import sha, source_index

STATUS=re.compile(r"^\s*\*\*Estado:\s*PASS_SCOPED\b",re.I)
PRODUCT={"lite":re.compile(r"\bLite\b",re.I),"plus":re.compile(r"\bPlus\b",re.I)}
SHA=re.compile(r"(?<![0-9a-f])[0-9a-f]{40}(?![0-9a-f])")
RUN=re.compile(r"https://github\.com/c2melendez/precision-lab-(lite|plus)/actions/runs/(\d+)")

def extract(root, audit):
    product=audit["product"]
    index, rows=source_index(root)
    candidates=[]
    deferred=[]
    for doc in audit["documents"]:
        path=root/doc["path"]
        raw=path.read_bytes()
        if sha(raw)!=doc["sha256"]:
            raise ValueError("document drift: "+doc["path"])
        lines=raw.decode("utf-8-sig").splitlines()
        statuses=[(i,line) for i,line in enumerate(lines,1) if STATUS.match(line)]
        if not statuses:
            continue
        titles=[m for m in doc["mentions"] if m["line"]==1]
        if len(statuses)!=1 or len(titles)!=1 or len(titles[0]["matrices"])!=1:
            deferred.append({"path":doc["path"],"reason":"NOT_SINGLE_EXPLICIT_SCOPE"})
            continue
        number,line=statuses[0]
        declaration=line.split("**")[1] if "**" in line else line
        if not PRODUCT[product].search(declaration) or PRODUCT["plus" if product=="lite" else "lite"].search(declaration):
            deferred.append({"path":doc["path"],"reason":"PRODUCT_SCOPE_NOT_EXACT"})
            continue
        m=titles[0]
        matrix=m["matrices"][0]
        case=m["id"]
        technical=[(i,line) for i,line in enumerate(lines,1) if "SHA técnico probado:" in line and len(SHA.findall(line))==1]
        run_links=[{"line":i,"run":int(run),"text":line} for i,line in enumerate(lines,1) for owner,run in RUN.findall(line) if owner==product]
        if len(technical)!=1 or not run_links:
            deferred.append({"path":doc["path"],"reason":"TECHNICAL_IDENTITY_OR_RUN_LINK_MISSING"})
            continue
        source,row=rows[(matrix,case)]
        candidates.append({"matrix":matrix,"id":case,"product":product,"source_sha256":source,
                           "row_sha256":row,"document":doc["path"],"document_sha256":doc["sha256"],
                           "decision_line":number,"historical_declaration":statuses[0][1],
                           "technical_sha":SHA.findall(technical[0][1])[0],"run_references":run_links,
                           "authority":"HISTORICAL_SCOPED_DECISION_REVIEW_REQUIRED",
                           "current_acceptance":None})
    counts=Counter((x["matrix"],x["id"]) for x in candidates)
    for x in candidates:
        if counts[(x["matrix"],x["id"])]>1:
            x["authority"]="OVERLAPPING_HISTORICAL_DECISION_REVIEW_REQUIRED"
    return {"schema":"sci-historical-scoped-decisions-v1","authority":"REVIEW_ONLY_NO_PASS",
            "product":product,"checkout":audit["checkout"],"candidates":candidates,
            "deferred":deferred,"candidate_documents":len(candidates),"unique_cases":len(counts),
            "current_contractual_acceptance":None}

if __name__=="__main__":
    root,report,output=map(Path,sys.argv[1:])
    result=extract(root,json.loads(report.read_text()))
    output.write_text(json.dumps(result,ensure_ascii=False,indent=2,sort_keys=True)+"\n")
    print(json.dumps({k:v for k,v in result.items() if k not in {"candidates","deferred"}},sort_keys=True))
