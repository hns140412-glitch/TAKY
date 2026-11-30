"""Bounded, offline synthetic QA harness; never grants operational approval.

Install under TAKY/ENFORCEMENT or pass --repo-root. Only this harness's JSON
report is written, in the OS temporary directory. Existing trusted tests may
write: protected inputs are checked before and after every invocation.
JS evidence must explicitly report success and PREVIEW_NOT_OPERATIONAL=false.
This harness is not a network sandbox: run only the listed, audited offline tests.
"""

from __future__ import annotations

import argparse
import ast
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone


TESTS = (
    ("RAW_MINING", "ENFORCEMENT/taky_central_source_factory_test.py", 5),
    ("INDEXING_OWNER", "ENFORCEMENT/reference_index_owner_receipt_test.py", 10),
    ("RAW_MINING", "ENFORCEMENT/cross_engine_growth_e2e_test.py", 1),
    ("FORMING_DRAFT", "LEARNING/intake/index-forming-learning-consumption.test.js", None),
    ("LEARNING_PREVIEW", "LEARNING/projection/forming-approved-consumption.preview.e2e.test.js", None),
    ("OUTCOME_FEEDBACK", "LEARNING/lifecycle/real-outcome-growth-e2e.test.js", None),
)
PROTECTED = (
    "CURRENT/DATA/LEARNING_REFERENCE_PATTERN_PROJECTION_CURRENT.json",
    "LEARNING/data/mining-learning-pattern-registry-v1.json",
    "CURRENT/DATA/REFERENCE_INTAKE_DISPOSITION_LEDGER.json",
)
STAGES = tuple(dict.fromkeys(t[0] for t in TESTS))
TIMEOUT = 25


def sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def snapshot(roots, required):
    """Bounded SHA check of explicit high-authority files, never full RAW/current trees."""
    result = {}
    for path in required:
        if not path.is_file() or path.is_symlink():
            raise FileNotFoundError(f"Required protected regular file missing: {path}")
        result[str(path)] = sha(path)
    return dict(sorted(result.items()))


def changed(before, after):
    return [p for p in sorted(before.keys() | after.keys()) if before.get(p) != after.get(p)]


def execute(command, cwd, env):
    start = time.monotonic()
    proc = subprocess.Popen(command, cwd=cwd, env=env, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, stdin=subprocess.DEVNULL,
                            start_new_session=os.name != "nt",
                            creationflags=subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0)
    timed_out = False
    try:
        out, err = proc.communicate(timeout=TIMEOUT)
    except subprocess.TimeoutExpired:
        timed_out = True
        if os.name == "nt":
            try:
                subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                               capture_output=True, timeout=3, check=False)
            finally:
                proc.kill()
        else:
            import signal
            os.killpg(proc.pid, signal.SIGKILL)
        out, err = proc.communicate(timeout=3)
    return {"command": command, "cwd": str(cwd), "timeout_seconds": TIMEOUT,
            "timed_out": timed_out, "exit_code": proc.returncode,
            "duration_seconds": round(time.monotonic() - start, 6),
            "stdout": out.decode("utf-8", errors="replace"),
            "stderr": err.decode("utf-8", errors="replace")}


def evidence(record, count, javascript):
    output = record["stdout"] + "\n" + record["stderr"]
    checks = {"exit_zero": record["exit_code"] == 0,
              "within_timeout": not record["timed_out"]}
    if count is not None:
        checks["expected_test_count"] = bool(re.search(rf"Ran\s+{count}\s+tests?\b", output))
        checks["explicit_python_ok"] = bool(re.search(r"(?m)^OK\s*$", output))
    elif not javascript:
        checks["explicit_worker_pass"] = bool(re.search(r'"state"\s*:\s*"PASS"', output))
    if javascript:
        name = Path(record["command"][-1]).name
        expected_markers = {
            "index-forming-learning-consumption.test.js": "INDEX_FORMING_LEARNING_CONSUMPTION:",
            "forming-approved-consumption.preview.e2e.test.js": "BOUND_FORMING_LEARNING_PREVIEW_PASS",
            "real-outcome-growth-e2e.test.js": "REAL_OUTCOME_GROWTH_E2E_PASS",
        }
        marker = expected_markers.get(name)
        checks["explicit_success_marker"] = bool(marker) and marker in output
        if name == "forming-approved-consumption.preview.e2e.test.js":
            # This is a scoped non-operational preview; a real app/learner
            # mutation must NOT be inferred from a fixture-only approval.
            for field, value in (("app_runtime_bound", False),
                                 ("persisted_learning_feedback", False),
                                 ("approved_real_source", False),
                                 ("current_unchanged", True),
                                 ("registry_unchanged", True)):
                checks["preview_"+field] = bool(re.search(
                    rf'"{field}"\s*:\s*{str(value).lower()}\b', output))
    return checks


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--vault-root", type=Path)
    parser.add_argument("--include-vault-test", action="store_true")
    parser.add_argument("--repeat", type=int, choices=(1, 2, 3), default=1)
    parser.add_argument("--self-check", action="store_true", help="Static/in-memory checks only; no real suite")
    args = parser.parse_args(argv)
    repo = args.repo_root.resolve()
    vault = (args.vault_root or Path(r"D:\Git PWA\TAKY-SOURCE-VAULT")).resolve()
    report = {"schema_version": 1, "created_utc": datetime.now(timezone.utc).isoformat(),
              "repo_root": str(repo), "vault_root": str(vault), "repeat": args.repeat,
              "overall": "FAIL", "synthetic_status": "UNEXECUTED",
              "operational_scope": "HOLD_NOT_ATTESTED", "errors": [],
              "verify": {"all_invocations_executed": False, "all_tests_synthetic_verified": False,
                         "protected_sha256_unchanged": False, "operating_state_hold_correct": True},
              "scope": {"purpose": "TEST_HARNESS_ONLY", "production_engine": False,
                        "source_owner": False, "approvals_granted": False,
                        "network_api_calls_authorized": False,
                        "network_isolation_enforced": False,
                        "execution_policy": "Allowlisted previously audited offline synthetic tests only",
                        "excluded": ["ENFORCEMENT/central_forming_review_queue_test.py"],
                        "writes": "Harness writes one OS-temp JSON report only; protected test writes fail gate",
                        "operational_attestation": "No live workers, providers, promotion or operational readiness attested"},
              "stages": {s: {"status": "UNEXECUTED", "evidence": []} for s in STAGES}}
    try:
        if args.self_check:
            report["unexecuted_reason"] = "Static self-check requested; real repository suite not invoked"
            ast.parse(Path(__file__).read_text(encoding="utf-8"))
            fixture = {"command": ["node", "forming-approved-consumption.preview.e2e.test.js"],
                       "stdout": 'BOUND_FORMING_LEARNING_PREVIEW_PASS {"app_runtime_bound":false,'
                                 '"persisted_learning_feedback":false,"approved_real_source":false,'
                                 '"current_unchanged":true,"registry_unchanged":true}',
                       "stderr": "", "exit_code": 0, "timed_out": False}
            assert all(evidence(fixture, None, True).values())
            assert not all(evidence({**fixture, "stdout": fixture["stdout"].replace(
                '"app_runtime_bound":false', '"app_runtime_bound":true')}, None, True).values())
            assert changed({"a": "1"}, {"a": "2", "b": "3"}) == ["a", "b"]
            report["static_self_check"] = "PASS"
        else:
            if not repo.is_dir():
                raise FileNotFoundError(f"TAKY repository absent: {repo}")
            current = repo / "CURRENT"
            if not current.is_dir():
                raise FileNotFoundError(f"CURRENT directory absent: {current}")
            # No recursive scan of RAW, CURRENT or large source vault. Existing
            # source/index tests exercise RAW SHA checks on their own fixtures.
            roots = []
            required = [repo / p for p in PROTECTED] + [repo / "MASTER/FORMING_PROTOCOL.md"]
            before = snapshot(roots, required)
            report["protected_explicit_files"] = [str(p) for p in required]
            report["raw_full_tree_sha_attested"] = False
            report["sha256_before"] = before
            plan = list(TESTS)
            if args.include_vault_test:
                plan.append(("RAW_MINING", str(vault / "RUN_MINING_QUEUE_WORKER_TEST.py"), None))
            for _, relative, _ in plan:
                if not (repo / relative).is_file():
                    raise FileNotFoundError(f"Required test missing: {repo / relative}")
            node = shutil.which("node")
            if not node:
                raise FileNotFoundError("Node executable unavailable")
            env = os.environ.copy()
            env.update(PYTHONUTF8="1", PYTHONIOENCODING="utf-8", PYTHONDONTWRITEBYTECODE="1",
                       NO_COLOR="1", CI="1")
            for repetition in range(1, args.repeat + 1):
                for stage, relative, count in plan:
                    path = repo / relative
                    js = path.suffix == ".js"
                    entry = {"test": relative, "repetition": repetition, "expected_test_count": count}
                    report["stages"][stage]["evidence"].append(entry)
                    try:
                        entry.update(execute([node if js else sys.executable, str(path)],
                                             vault if path.parent == vault else repo, env))
                        entry["verify"] = evidence(entry, count, js)
                        # The optional vault smoke uses a JSON state=PASS receipt,
                        # unlike unittest; evidence() validates that contract.
                        after = snapshot(roots, required)
                        entry["changed_protected_paths"] = changed(before, after)
                        entry["verify"]["protected_sha256_unchanged"] = not entry["changed_protected_paths"]
                        entry["status"] = "SYNTHETIC_VERIFIED" if all(entry["verify"].values()) else "FAIL"
                    except Exception as exc:
                        entry.update(status="FAIL", error=f"{type(exc).__name__}: {exc}")
                    if entry["status"] == "FAIL":
                        report["errors"].append(f"Failed: {relative}, repetition {repetition}")
            final = snapshot(roots, required)
            report["sha256_after"] = final
            report["verify"] = {"protected_sha256_unchanged": final == before,
                                "all_tests_synthetic_verified": all(e.get("status") == "SYNTHETIC_VERIFIED" for s in report["stages"].values() for e in s["evidence"]),
                                "all_invocations_executed": sum(len(s["evidence"]) for s in report["stages"].values()) == len(plan) * args.repeat,
                                "operating_state_hold_correct": report["operational_scope"] == "HOLD_NOT_ATTESTED"}
            for stage in report["stages"].values():
                stage["status"] = "SYNTHETIC_VERIFIED" if stage["evidence"] and all(
                    e["status"] == "SYNTHETIC_VERIFIED" for e in stage["evidence"]) else "FAIL"
            if not report["errors"] and all(report["verify"].values()):
                report.update(overall="PASS", synthetic_status="SYNTHETIC_VERIFIED")
    except Exception as exc:
        report["errors"].append(f"{type(exc).__name__}: {exc}")
    report["real_suite_executed"] = any(s["evidence"] for s in report["stages"].values())
    if report["overall"] != "PASS" and report["real_suite_executed"]:
        report["synthetic_status"] = "FAIL"
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", prefix="MIFL_LOOP_SYNTHETIC_GATE_",
                                         suffix=".json", delete=False) as stream:
            json.dump(report, stream, ensure_ascii=False, indent=2)
            report_path = stream.name
        print(json.dumps({"overall": report["overall"], "synthetic_status": report["synthetic_status"],
                          "operational_scope": report["operational_scope"], "report": report_path,
                          "static_self_check": report.get("static_self_check"),
                          "real_suite_executed": report["real_suite_executed"], "errors": report["errors"]}, ensure_ascii=False))
    except Exception as exc:
        print(f"REPORT_WRITE_FAILURE: {exc}", file=sys.stderr)
        return 1
    return 0 if report["overall"] == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())