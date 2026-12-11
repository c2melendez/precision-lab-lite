"""Verify native TR324 browser witnesses for the local SCI review queue."""
import argparse
import base64
import gzip
import io
import json
from pathlib import Path
import re
import zipfile

from adjudicate import strict_json
from ler_archive_verify import MAX_BYTES, get_bytes, need, read_json, sha

REPO = "c2melendez/precision-lab-lite"
CANDIDATE = "8564381c5c5a0a728a23fae37fc333d10660e5c1"
CHECKOUT = "79c95768ddb4dbf516ff0281b980ac05f892a013"
INTEGRATED = "46ea83d4a0f5fca0705732505a6ea2789c9e133a"
BASE = "e4319095bcbeca0b53b08ec223f8d5c652b7192e"
RUN, JOB, ARTIFACT = 48727034292, 149786930697, 16493688282
ARTIFACT_DIGEST = "8ce69e18fd0550e0f1269b5dcacecfbac6f569ffade02b7464ffb8b50ca74368"
SOURCE_DIGEST = "8d3904fd1c53f8af694caf66171b99caf821ca5d94dfbef8677d73b7a76054f7"
SOURCE_PATH = "qa/certification/legacy_sources/ejercicios_trigonometria.md.gz"
TEST_FILE = "tr324-improper-literal.spec.ts"
PROJECTS = {"desktop-chromium", "tablet-chromium", "mobile-chromium"}
ANSWERS = {"ID-I-09": r"\frac{\pi}{2}", "ID-H-10": "1"}


def source_rows(root):
    source = gzip.decompress((root / SOURCE_PATH).read_bytes())
    need(sha(source) == SOURCE_DIGEST, "Frozen source mismatch")
    result = {}
    for case, answer in ANSWERS.items():
        rows = [line for line in source.decode("utf-8").splitlines() if line.startswith(f"| {case} |")]
        need(len(rows) == 1 and f"`{answer}`" in rows[0], "Missing or changed source row")
        result[case] = (rows[0].split("`")[1], sha(rows[0].encode("utf-8")))
    return result


def read_report(raw):
    need(len(raw) <= MAX_BYTES and sha(raw) == ARTIFACT_DIGEST, "Playwright archive digest mismatch")
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        need(sum(e.file_size for e in archive.infolist()) <= MAX_BYTES, "Playwright archive exceeds read limit")
        matches = [e for e in archive.infolist() if e.filename == "playwright-report/index.html"]
        need(len(matches) == 1, "Missing or duplicate Playwright index")
        index = archive.read(matches[0])
    matches = re.findall(rb"data:application/zip;base64,([A-Za-z0-9+/=]+)", index)
    need(len(matches) == 1, "Missing or duplicate embedded report")
    inner = base64.b64decode(matches[0], validate=True)
    with zipfile.ZipFile(io.BytesIO(inner)) as report:
        entries = report.infolist()
        need(len(entries) == len({e.filename for e in entries})
             and sum(e.file_size for e in entries) <= 64 * 1024 * 1024, "Ambiguous or oversized report")
        summary = strict_json(report.read("report.json"))
        files = [f for f in summary["files"] if Path(f["fileName"]).name == TEST_FILE]
        need(len(files) == 1, "Missing or duplicate test file in report")
        file = strict_json(report.read(files[0]["fileId"] + ".json"))
        need(Path(file["fileName"]).name == TEST_FILE, "Wrong detailed report")
        return file["tests"]


def verify_witnesses(tests, rows):
    witnesses = {}
    for test in tests:
        need(len(test["results"]) == 1, "Unexpected retry or missing browser witness")
        (result,) = test["results"]
        attachments = result["attachments"]
        need(result["status"] == "passed" and len(attachments) == 1, "Browser witness did not pass")
        (attachment,) = attachments
        d = strict_json(attachment["body"])
        case, project = d["id"], d["project"]
        key = case, project
        need(case in ANSWERS and project in PROJECTS and key not in witnesses, "Wrong or duplicate browser identity")
        literal, row_hash = rows[case]
        need(attachment["name"] == case + "-native-ui" and attachment["contentType"] == "application/json"
             and test["projectName"] == project, "Browser report and attachment disagree")
        need(d["checkout"] == CHECKOUT and d["run"] == str(RUN)
             and d["attempt"] == "1" and d["retry"] == 0, "Wrong browser checkout, run or attempt")
        need(d["authority"] == "REVIEW_ONLY" and d["sourceSha"] == SOURCE_DIGEST
             and d["rowSha"] == row_hash and d["literal"] == literal and d["serialized"] == literal,
             "Wrong literal, source or authority")
        need(d["expected"] == ANSWERS[case] and not d["pageErrors"], "Wrong browser expectation or error")
        need(len(d["wire"]) == 2, "Missing or additional Worker traffic")
        request, response = d["wire"]
        send, receive = request["data"], response["data"]
        need(request["direction"] == "send" and response["direction"] == "receive"
             and send["requestId"] and send["requestId"] == receive["requestId"]
             and send["type"] == "evaluate" and send["expressionAlgebrite"].startswith("defintegral("),
             "Unbound Worker request")
        need(receive["success"] is True and receive["confidence"] == "SYMBOLIC"
             and receive["resultLatex"] == ANSWERS[case], "Wrong Worker result")
        witnesses[key] = {
            "criterion": case, "project": project, "row_sha256": row_hash,
            "request_id": send["requestId"], "expected": ANSWERS[case],
            "observed": receive["resultLatex"],
        }
    need(set(witnesses) == {(a, p) for a in ANSWERS for p in PROJECTS}, "Incomplete browser cohort")
    return [witnesses[key] for key in sorted(witnesses)]


def verify_provider(fetch=get_bytes):
    run = read_json(REPO, f"actions/runs/{RUN}", fetch)
    need(run["id"] == RUN and run["event"] == "pull_request" and run["head_sha"] == CANDIDATE
         and run["status"] == "completed" and run["conclusion"] == "success"
         and run["run_attempt"] == 1 and run["path"] == ".github/workflows/playwright.yml", "Wrong Playwright run")
    job = read_json(REPO, f"actions/jobs/{JOB}", fetch)
    need(job["run_id"] == RUN and job["run_attempt"] == 1 and job["status"] == "completed"
         and job["conclusion"] == "success" and job["name"] == "e2e", "Wrong Playwright job")
    for step in ("Run actions/checkout@v7", "Run E2E tests", "Upload Playwright report"):
        found = [s for s in job["steps"] if s["name"] == step]
        need(len(found) == 1 and found[0]["conclusion"] == "success", f"Step not executed: {step}")
    log = fetch(REPO, f"actions/jobs/{JOB}/logs").decode("utf-8")
    lines = log.splitlines()
    shas = [lines[i + 1].split()[-1] for i, line in enumerate(lines[:-1]) if "git log -1 --format=%H" in line]
    need(shas == [CHECKOUT], "Checkout differs in execution log")
    page = read_json(REPO, f"actions/runs/{RUN}/artifacts?per_page=100", fetch)
    records = [a for a in page["artifacts"] if a["name"] == "lite-playwright-report"]
    need(page["total_count"] == len(page["artifacts"]) and len(records) == 1, "Ambiguous Playwright artifact")
    (artifact,) = records
    need(artifact["id"] == ARTIFACT and artifact["expired"] is False
         and artifact["digest"] == f"sha256:{ARTIFACT_DIGEST}", "Wrong Playwright artifact")
    need(f"Artifact ID {ARTIFACT}" in log and ARTIFACT_DIGEST in log, "Upload evidence mismatch")
    pr = read_json(REPO, "pulls/150", fetch)
    need(pr["merged"] and pr["merge_commit_sha"] == INTEGRATED and pr["head"]["sha"] == CANDIDATE, "Wrong integrated PR")
    synthetic, integrated = (read_json(REPO, f"git/commits/{revision}", fetch)
                             for revision in (CHECKOUT, INTEGRATED))
    for commit, rev in ((synthetic, CHECKOUT), (integrated, INTEGRATED)):
        need(commit["sha"] == rev and [p["sha"] for p in commit["parents"]] == [BASE, CANDIDATE],
             "Unexpected merge parents")
    need(synthetic["tree"]["sha"] == integrated["tree"]["sha"], "Tested and integrated trees differ")
    return fetch(REPO, f"actions/artifacts/{ARTIFACT}/zip")


def evaluate(root, raw):
    rows = source_rows(root)
    tests = read_report(raw)
    witnesses = verify_witnesses(tests, rows)
    negatives = {
        "omitted": tests[:-1],
        "duplicated": [*tests[:-1], tests[0]],
    }
    from copy import deepcopy
    for field, value in (("checkout", BASE), ("expected", "0")):
        modified = deepcopy(tests)
        attachment = modified[0]["results"][0]["attachments"][0]
        record = strict_json(attachment["body"])
        record[field] = value
        attachment["body"] = json.dumps(record)
        negatives[field] = modified
    rejected = {}
    for name, modified in negatives.items():
        try:
            verify_witnesses(modified, rows)
        except ValueError as exc:
            rejected[name] = str(exc)
        else:
            raise ValueError("Incorrect evidence was accepted: " + name)
    return {
        "authority": "BROWSER_OBSERVATION_REVIEW_ONLY",
        "repository": REPO, "matrix": "TR324", "pr": 150, "candidate": CANDIDATE,
        "checkout": CHECKOUT, "integrated": INTEGRATED, "run": RUN, "attempt": 1, "job": JOB,
        "artifact": ARTIFACT, "artifact_sha256": ARTIFACT_DIGEST, "source_sha256": SOURCE_DIGEST,
        "witnesses": witnesses, "negative_controls": rejected, "certification_pass_count": 0,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = evaluate(Path.cwd(), verify_provider())
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(f"Verified {len(result['witnesses'])} browser observations for SCI review")
