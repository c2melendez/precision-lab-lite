"""Build review proposals only; preserve declarations, source and observed result lines.
Never emit scientific-acceptance-spec-v1, infer required gates, or update PASS.
"""
import argparse
import json
from pathlib import Path
import re
from collections import Counter
from historical_authority_audit import sha
from historical_native_anchor import exact_log_witness

CURRENT={
    "lite":{"checkout":"b63d9c5909d799ce825ff13abeb588fcccab5946","run":47320444237,"job":144998263232,"authority":"CANONICAL_CHECKOUT"},
    "plus":{"checkout":"e62a98d42d444e748ffd0134b55adf65c4f84c91","run":47313212521,"job":144973566910,"authority":"PR74_TESTED_CHECKOUT_NOT_CANONICAL"},
}
# Observations transcribed from authenticated provider job logs, not a claim
# that the raw log bytes were archived. Numbers are native file/test counts.
# Each entry is tied to one exact candidate path by the original anchor report.
LITE_JOBS={
    "AS-EXP-09":125837341287,"AS-EXP-10":125840349282,
    "AS-FAC-01":125842936849,"AS-FAC-02":125847601782,"AS-FAC-03":125849819443,"AS-FAC-04":125850846282,
    "AS-FAC-05":125851826953,"AS-FAC-06":125853504757,"AS-FAC-07":125855107647,"AS-FAC-08":125856885937,
    "AS-FAC-09":125858500783,"AS-FAC-10":125860210185,"AS-FAC-11":127098241077,"AS-FAC-12":127099129671,
    "AS-PF-01":127100842768,"AS-PF-02":127102861654,"AS-PF-03":127104350172,"AS-PF-04":127110274111,
    "AS-PF-05":127111748828,"AS-PF-06":127114103838,"AS-PF-07":127115546554,"AS-PF-08":127117557703,
    "AS-RAT-01":127119164290,"AS-RAT-02":127120740628,"AS-RAT-03":127122211242,"AS-RAT-04":127124149994,
    "AS-RAT-05":127125856540,"AS-RAT-06":127130438068,"AS-RAT-08":127138446862,"AS-RAT-09":127149296803,"AS-RAT-10":127152001340,
    "AS-A-06":127157415881,"AS-A-07":127169359455,
    "EC-D-07":129605750702,"EC-D-09":129661189851,"EC-D-10":129667281004,
}
PLUS_JOBS={
    **{k:127119623582 for k in ["AS-PF-01","AS-PF-02","AS-PF-06","AS-PF-07","AS-PF-08"]},
    **{k:127113337651 for k in ["AS-PF-03","AS-PF-04","AS-PF-05"]},
    **{k:127131751813 for k in ["AS-RAT-01","AS-RAT-02","AS-RAT-05","AS-RAT-06"]},
    "AS-RAT-07":127150578860,"AS-RAT-08":127156057529,"AS-A-06":127160259451,"AS-A-07":127169491200,
    "EC-D-07":129604723948,"EC-D-08":129627609135,"EC-D-09":129661261621,"EC-D-10":129671028127,
    "EC-I-01":129753085816,"EC-I-02":129772312332,
}
DISCREPANCIES={
    "AS-RAT-07":{"run":41994849117,"job":127135447951,"checkout":"0f7daaeb73485465809c66e20ac03ea121a26d23","test_blob":"b536e8976b6604191233caa981012daa07562d93"},
    "EC-D-08":{"run":42754588411,"job":129625897572,"checkout":"b8c3ffcf7815c373c7f46849dc547d1cf1864de8","test_blob":"d94d9d8f6875781162fab119328bfac2011a9443"},
}
def require(ok,msg):
    if not ok: raise ValueError(msg)

def proposal(c, product, doc, jobs, discrepancies):
    require(c["product"]==product,"foreign product")
    require(sha(doc)==c["document_sha256"],"document drift")
    require(c["historical_row_matches"] is True,"source row mismatch")
    require(c["current_test"] and (c["historical_test"] or c["id"] in discrepancies),"test identity missing")
    require(c["declared_test_blob_matches"] is not False,"declared blob mismatch")
    lines=doc.decode("utf-8-sig").splitlines()
    require(lines[c["decision_line"]-1]==c["historical_declaration"],"declaration drift")
    id_=c["id"]
    count=1 if c["matrix"]=="AS114" else 2
    if id_ in discrepancies:
        d=discrepancies[id_]
        require(d["checkout"]!=c["technical_sha"],"expected identity discrepancy")
        require(any(ref["run"]==d["run"] and ref["provider"]["head_sha"]==d["checkout"] and ref["provider"]["run_attempt"]==1 and ref["provider"]["conclusion"]=="success" for ref in c["run_references"]),"discrepancy provider mismatch")
        historical={**d,"status":"DECLARATION_SHA_DISCREPANCY_REVIEW_REQUIRED","observed_passing_test_count":count}
    else:
        require(id_ in jobs,"missing observed job")
        matches=[w for w in c["historical_log_witnesses"] if w["job"]==jobs[id_]]
        require(len(matches)==1,"historical job not uniquely anchored")
        run=matches[0]["run"]
        require(any(ref["run"]==run and ref["provider"]["head_sha"]==c["technical_sha"] and ref["provider"]["run_attempt"]==1 and ref["provider"]["conclusion"]=="success" for ref in c["run_references"]),"historical run identity mismatch")
        historical={"checkout":c["technical_sha"],"run":run,"job":jobs[id_],"status":"PROVIDER_LOG_RESULT_OBSERVED","observed_passing_test_count":count}
    # Include complete authority text; do not synthesize mandatory gates/layers.
    return {"schema":"sci-acceptance-proposal-review-v1","product":product,"matrix":c["matrix"],"id":id_,
        "source_sha256":c["source_sha256"],"row_sha256":c["row_sha256"],
        "document":c["document"],"document_sha256":c["document_sha256"],"authority_text":doc.decode("utf-8-sig"),
        "historical_declaration":c["historical_declaration"],"declared_historical_sha":c["technical_sha"],
        "historical":historical,"test_path":c["test_path"],"historical_test":c["historical_test"],
        "declared_sha_test_missing":c["historical_test"] is None,
        "current_test":c["current_test"],"test_blob_unchanged":c["test_blob_unchanged"],
        "current_observation":{**CURRENT[product],"observed_passing_test_count":count},
        "log_review_method":"AUTHENTICATED_CONNECTOR_DIRECT_RESULT_LINES_NOT_RAW_LOG_ARCHIVE",
        "required_layers":None,"required_gates":None,"approval":None,"current_acceptance":None,
        "status":"REVIEW_IDENTITY_DISCREPANCY" if id_ in discrepancies else "REVIEW_CHANGED_TEST" if not c["test_blob_unchanged"] else "REVIEW_EXPLICIT_SCOPE_AND_GATES"}
def build(root, anchors):
    product=anchors["product"]
    jobs=LITE_JOBS if product=="lite" else PLUS_JOBS
    discrepancies=DISCREPANCIES if product=="lite" else {}
    require(anchors["authority"]=="HISTORICAL_REVIEW_ONLY_NO_PASS_NO_REUSE","foreign report authority")
    require(len(anchors["candidates"])==len(jobs)+len(discrepancies),"unexpected scope count")
    rows=[proposal(c,product,(root/c["document"]).read_bytes(),jobs,discrepancies) for c in anchors["candidates"]]
    require(len({(x["matrix"],x["id"]) for x in rows})==len(rows),"duplicate case")
    return {"schema":"sci-acceptance-proposal-batch-v1","authority":"REVIEW_ONLY_NO_PASS_NO_CONTRACT",
            "product":product,"proposals":rows,"counts":dict(Counter(x["status"] for x in rows)),
            "contractual_denominator":None,"new_pass":0}
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("root",type=Path)
    p.add_argument("anchors",type=Path)
    p.add_argument("output",type=Path)
    a=p.parse_args()
    out=build(a.root,json.loads(a.anchors.read_text()))
    a.output.write_text(json.dumps(out,ensure_ascii=False,indent=2,sort_keys=True)+"\n")
    print(out["product"],len(out["proposals"]),out["counts"])
