"""DEP04: triage verified LER archive against local authority, without granting PASS."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

def sha(data):
    return hashlib.sha256(data).hexdigest()

def triage(rows, specifications, references):
    ids=[r["id"] for r in rows]
    if len(ids)!=len(set(ids)):
        raise ValueError("duplicate evidence ID")
    by={}
    for spec in specifications:
        if spec["matrix"]!="LER" or spec["status"]!="STRUCTURED_SCOPE_VALID_NOT_ACCEPTED":
            continue
        for id_ in spec["ids"]:
            by.setdefault(id_,[]).append(spec)
    result=[]
    for row in rows:
        id_=row["id"]
        contracts=by.get(id_,[])
        if row["observation"]=="FAIL_OBSERVED":
            status="DIAGNOSE_PRODUCT"
        elif row["observation"]!="REVIEW_TEST_OK":
            status="NATIVE_WITNESS_REQUIRED"
        elif len(contracts)>1:
            status="RECONCILE_OVERLAPPING_AUTHORITY"
        elif not contracts:
            status="STRUCTURED_AUTHORITY_REQUIRED"
        else:
            status="REVIEW_CONTRACT_AND_LAYER_RECEIPTS"
        result.append({**row,"status":status,"contract_candidates":contracts,
                       "historical_reference_candidates":references.get(id_,[]),
                       "certification":"REVIEW"})
    return result

def historical_refs(root, ids):
    """Exact mention only; prose is never an approved contract or receipt."""
    found={}
    skipped=[]
    token=re.compile(r"(?<![A-Za-z0-9_-])[A-Z]{2}(?:-[A-Z]{1,3})?-\d{2,3}(?![A-Za-z0-9_-])")
    base=root/"qa/certification"
    for path in sorted(base.rglob("*ACCEPTANCE*.md")):
        rel=path.relative_to(root).as_posix()
        if not path.resolve().is_relative_to(base.resolve()) or path.stat().st_size>2_000_000:
            skipped.append(rel)
            continue
        raw=path.read_bytes()
        try:
            body=raw.decode("utf-8-sig")
        except UnicodeError:
            skipped.append(rel)
            continue
        matches={}
        for n,line in enumerate(body.splitlines(),1):
            for id_ in set(token.findall(line))&ids:
                matches.setdefault(id_,[]).append(n)
        for id_,lines in matches.items():
            found.setdefault(id_,[]).append({"path":rel,"sha256":sha(raw),"lines":lines,
                                             "authority":"REFERENCE_ONLY_NOT_ACCEPTANCE"})
    return found,skipped


# UI evidence is a complementary observation, not a gate or a PASS proposal.
UI_PROJECTS = {"desktop-chromium", "tablet-chromium", "mobile-chromium"}
UI_XML = "ler-symbolic-ui.xml"
UI_NAME = "ler-ev-symbolic-observation.json"
UI_SPEC = "e2e/ler-ev-symbolic-literal.spec.ts"
UI_WORKFLOW = ".github/workflows/sci-ler-symbolic-literals-ui.yml"


def reconcile_ui(raw, spec, fixture, source_digest, archive, expected_ids):
    """Validate ZIP, JUnit, attachment, origin and both row hash conventions."""
    import io
    import zipfile
    import xml.etree.ElementTree as ET
    from adjudicate import strict_json
    from ler_archive_verify import MAX_BYTES, need

    need(archive.get("schema") == "sci-ler-archive-integrity-v1"
         and archive.get("authority") == "INTEGRITY_ONLY_NO_PASS_NO_REUSE"
         and archive.get("archive_bytes_verified") is True
         and archive.get("reconstructed") is True
         and archive.get("certification_pass_count") == 0
         and archive.get("repository") == "c2melendez/precision-lab-lite",
         "Unverified engine archive")
    need(len(raw) <= MAX_BYTES and sha(raw) == spec["digest"], "UI ZIP digest mismatch")
    by_id = {r["id"]: r for r in fixture}
    engine = {r["id"]: r for r in archive["per_id"]}
    need(len(by_id) == len(fixture) and len(engine) == len(archive["per_id"])
         and set(by_id) == set(engine) and expected_ids and expected_ids <= set(by_id),
         "Ambiguous source/engine/UI cohort")
    expected = {(case, project) for case in expected_ids for project in UI_PROJECTS}
    witnesses = {}
    with zipfile.ZipFile(io.BytesIO(raw)) as bundle:
        entries = [e for e in bundle.infolist() if not e.is_dir()]
        names = {e.filename for e in entries}
        need(len(names) == len(entries) == 1 + 2 * len(expected)
             and sum(e.file_size for e in entries) <= MAX_BYTES
             and UI_XML in names, "Ambiguous or oversized UI ZIP")
        need(all(not n.startswith("/") and "\\" not in n and
                 all(part not in ("", ".", "..") for part in n.split("/")) for n in names),
             "Unsafe UI ZIP member")
        xml = bundle.read(UI_XML)
        root = ET.fromstring(xml)
        need(root.tag == "testsuites" and root.get("tests") == str(len(expected))
             and all(root.get(k) == "0" for k in ("failures", "errors", "skipped")),
             "Nonpositive UI JUnit summary")
        suites = root.findall("testsuite")
        need(len(suites) == len(UI_PROJECTS)
             and {s.get("hostname") for s in suites} == UI_PROJECTS
             and len(list(root.iter("testcase"))) == len(expected),
             "Wrong UI JUnit project inventory")
        used = {UI_XML}
        for suite in suites:
            project = suite.get("hostname")
            cases = suite.findall("testcase")
            need(suite.get("name") == Path(UI_SPEC).name
                 and suite.get("tests") == str(len(expected_ids))
                 and len(cases) == len(expected_ids)
                 and all(suite.get(k) == "0" for k in ("failures", "errors", "skipped")),
                 "Wrong UI suite or summary")
            for test in cases:
                case = (test.get("name") or "").split(" ", 1)[0]
                key = (case, project)
                need(key in expected and key not in witnesses
                     and test.get("classname") == Path(UI_SPEC).name
                     and test.get("name") == case + " verifies the exact form and applicable scalar or domain view"
                     and not any(c.tag in ("failure", "error", "skipped") for c in test),
                     "Unexpected or nonpositive UI testcase")
                matches = re.findall(r"\[\[ATTACHMENT\|([^\]\r\n]+)\]\]", "".join(test.itertext()))
                need(len(matches) == 1, "Missing or ambiguous UI attachment")
                attachment = matches[0]
                parts = attachment.split("/")
                need(len(parts) == 4 and parts[0] == "test-results"
                     and parts[2] == "attachments" and parts[3].startswith(case + "-")
                     and parts[3].endswith(".json"), "Wrong UI attachment path")
                receipt = "/".join(parts[:2]) + "/" + UI_NAME
                need({attachment, receipt} <= names and not ({attachment, receipt} & used),
                     "Missing or duplicated UI receipt")
                payload = bundle.read(receipt)
                need(payload == bundle.read(attachment), "UI attachment differs from receipt")
                used.update((receipt, attachment))
                row = strict_json(payload)
                source = by_id[case]
                native = engine[case]
                raw_row = source["source_row"]
                fixture_hash = sha(json.dumps(source, sort_keys=True, ensure_ascii=False).encode())
                markdown_hash = sha(raw_row.encode("utf-8"))
                need(row.get("schema") == "sci-literal-ui-observation-v1"
                     and row.get("authority") == "REVIEW_ONLY" and row.get("matrix") == "LER"
                     and row.get("repository") == archive["repository"]
                     and row.get("checkout") == archive["checkout"]
                     and row.get("runId") == str(spec["run"])
                     and row.get("runAttempt") == "1" and type(row.get("retry")) is int and row["retry"] == 0
                     and row.get("id") == case and row.get("project") == project
                     and row.get("sourceSha256") == source_digest
                     and native.get("source_sha256") == source_digest
                     and native.get("fixture_row_sha256") == fixture_hash
                     and row.get("row") == raw_row and row.get("rowSha256") == markdown_hash
                     and row.get("literal") == raw_row.split("\x60")[1]
                     and isinstance(row.get("serialized"), str) and bool(row["serialized"].strip())
                     and row.get("errors") == [], "UI/engine/source identity mismatch")
                if "domainError" in row:
                    need(isinstance(row["domainError"], str) and bool(row["domainError"].strip())
                         and not {"reentry", "display"} & set(row), "Invalid UI domain observation")
                else:
                    need(all(isinstance(row.get(k), str) and bool(row[k].strip())
                             for k in ("reentry", "display", "reference")),
                         "Missing UI presentation or reentry observation")
                witnesses[key] = {"project": project, "run": spec["run"], "job": spec["job"],
                    "artifact": spec["artifact"], "artifact_sha256": spec["digest"],
                    "junit_sha256": sha(xml), "receipt_sha256": sha(payload),
                    "source_row_sha256": markdown_hash, "fixture_row_sha256": fixture_hash,
                    "status": "UI_OBSERVATION_REVIEW_ONLY"}
        need(set(witnesses) == expected and used == names, "Incomplete or extraneous UI evidence")
    return {case: [witnesses[case, p] for p in sorted(UI_PROJECTS)] for case in sorted(expected_ids)}


def ui_provider(archive, spec, fetch=None):
    """Fetch a distinct first-attempt native UI run on the exact engine checkout."""
    from ler_archive_verify import get_bytes, need, read_json, HEX
    if fetch is None:
        fetch = get_bytes
    repo = archive["repository"]
    run, job, artifact = (spec[k] for k in ("run", "job", "artifact"))
    need(repo == "c2melendez/precision-lab-lite"
         and all(type(n) is int and n > 0 for n in (run, job, artifact))
         and isinstance(spec["digest"], str) and HEX.fullmatch(spec["digest"]),
         "Invalid UI provider identity")
    r = read_json(repo, f"actions/runs/{run}", fetch)
    need(r.get("id") == run and r.get("head_sha") == archive["checkout"]
         and r.get("event") == "push" and r.get("run_attempt") == 1
         and r.get("status") == "completed" and r.get("conclusion") == "success"
         and r.get("path", "").split("@", 1)[0] == UI_WORKFLOW
         and (r.get("repository") or {}).get("full_name") == repo, "Wrong UI run")
    page = read_json(repo, f"actions/runs/{run}/attempts/1/jobs?per_page=100", fetch)
    jobs = [j for j in page["jobs"] if j.get("name") == "literal-ui"]
    need(page["total_count"] == len(page["jobs"]) and len(jobs) == 1
         and jobs[0].get("id") == job and jobs[0].get("status") == "completed"
         and jobs[0].get("conclusion") == "success", "Wrong UI job")
    for step in ("Run actions/checkout@v4", "Verify stable scalar and frozen EV-T worker semantics",
                 "Verify frozen exact results, decimal display and complex domain",
                 "Run actions/upload-artifact@v4"):
        hits = [s for s in jobs[0]["steps"] if s.get("name") == step]
        need(len(hits) == 1 and hits[0].get("status") == "completed"
             and hits[0].get("conclusion") == "success", "UI step not executed: " + step)
    log = fetch(repo, f"actions/jobs/{job}/logs").decode("utf-8")
    lines = log.splitlines()
    checkouts = [lines[i+1].split()[-1] for i, line in enumerate(lines[:-1])
                 if "git log -1 --format=%H" in line and lines[i+1].split()]
    need(checkouts == [archive["checkout"]] and f"Artifact ID {artifact}" in log
         and "SHA256 digest of uploaded artifact zip is " + spec["digest"] in log,
         "UI checkout/upload log mismatch")
    page = read_json(repo, f"actions/runs/{run}/artifacts?per_page=100", fetch)
    found = [a for a in page["artifacts"] if a.get("name") == "ler-symbolic-literal-observations"]
    need(page["total_count"] == len(page["artifacts"]) and len(found) == 1
         and found[0].get("id") == artifact and found[0].get("expired") is False
         and found[0].get("digest") == "sha256:" + spec["digest"]
         and (found[0].get("workflow_run") or {}).get("id") == run
         and (found[0].get("workflow_run") or {}).get("head_sha") == archive["checkout"],
         "UI artifact identity mismatch")
    return fetch(repo, f"actions/artifacts/{artifact}/zip")


def ui_cohort(target):
    # Fail closed if the reviewed declaration format changes. Do not infer from receipts.
    text = (target / UI_SPEC).read_text(encoding="utf-8")
    ids = re.findall(r'^\s*\{ id: "(EV-[A-Z]+-\d{2})",', text, re.M)
    if not ids or len(ids) != len(set(ids)):
        raise ValueError("Missing or duplicate declared UI cohort")
    return set(ids)


def intake(target, archive, ui_spec=None):
    checkout=subprocess.check_output(["git","-C",str(target),"rev-parse","HEAD"],text=True).strip()
    sys.path.insert(0,str(target/"scripts/certification"))
    from batch_v2 import ler_fixture
    from source_census import census
    source=census(target)
    product=source["product"]
    if not (archive.get("schema")=="sci-ler-archive-integrity-v1"
            and archive.get("authority")=="INTEGRITY_ONLY_NO_PASS_NO_REUSE"
            and archive.get("repository")=="c2melendez/precision-lab-"+product
            and archive.get("checkout")==checkout
            and archive.get("archive_bytes_verified") is True
            and archive.get("reconstructed") is True
            and archive.get("certification_pass_count")==0):
        raise ValueError("archive or checkout identity mismatch")
    fixture,digest=ler_fixture(target)
    expected={r["id"]:sha(json.dumps(r,sort_keys=True,ensure_ascii=False).encode()) for r in fixture}
    rows=archive["per_id"]
    if (len(rows)!=len(expected) or {r["id"] for r in rows}!=set(expected)
        or any(r["source_sha256"]!=digest or r["fixture_row_sha256"]!=expected[r["id"]] for r in rows)
        or dict(Counter(r["observation"] for r in rows))!=archive["counts"]):
        raise ValueError("archive source identity or counts mismatch")
    refs,skipped=historical_refs(target,set(expected))
    authority=source["local_authority_inventory"]
    result=triage(rows,authority["structured_specifications"],refs)
    ui = {}
    if ui_spec is not None:
        ui = reconcile_ui(ui_provider(archive, ui_spec), ui_spec, fixture, digest,
                          archive, ui_cohort(target))
        for row in result:
            row["ui_observation_candidates"] = ui.get(row["id"], [])
    return {"schema":"sci-adjudication-intake-v1","authority":"TRIAGE_ONLY_NO_PASS_NO_REUSE",
            "repository":archive["repository"],"checkout":checkout,"run":archive["run"],
            "artifact_sha256":archive["artifact_sha256"],"counts":dict(Counter(r["status"] for r in result)),
            "historical_documents_with_exact_mentions":len({d["path"] for docs in refs.values() for d in docs}),
            "positive_ids_with_reference_candidates":sum(r["observation"]=="REVIEW_TEST_OK" and bool(r["historical_reference_candidates"]) for r in result),
            "skipped_historical_documents":skipped,"rows":result,
            **({"ui_ids":len(ui),"ui_observations":sum(map(len,ui.values()))} if ui_spec is not None else {}),
            "contractual_denominator":None,"certification_pass_count":0}

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--target",type=Path,required=True)
    p.add_argument("--archive",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    for key in ("run", "job", "artifact"):
        p.add_argument("--ui-"+key, type=int)
    p.add_argument("--ui-digest")
    a=p.parse_args()
    ui = {key:getattr(a,"ui_"+key) for key in ("run","job","artifact","digest")}
    if any(v is not None for v in ui.values()) and not all(v is not None for v in ui.values()):
        p.error("All four UI provider fields are required")
    result=intake(a.target.resolve(),json.loads(a.archive.read_text()),ui if ui["run"] is not None else None)
    a.output.write_text(json.dumps(result,sort_keys=True,indent=2)+"\n")
    print(json.dumps({k:v for k,v in result.items() if k!="rows"},sort_keys=True))
