#!/usr/bin/env python3
from __future__ import annotations
import hashlib,json

SCHEMA="TAKY_DESIGN_GATE_RECEIPT_V1"

def _hash(x)->str:
    return hashlib.sha256(json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(",",":")).encode()).hexdigest()

def issue(evidence:dict)->dict:
    required=("app_id","screen_id","approved_reference_sha256","runtime_render_sha256","comparison_pass")
    missing=[k for k in required if evidence.get(k) in (None,"")]
    if missing:return {"pass":False,"error":"EVIDENCE_MISSING","missing":missing}
    if evidence.get("comparison_pass") is not True:
        return {"pass":False,"error":"VISUAL_COMPARISON_FAILED"}
    for k in ("approved_reference_sha256","runtime_render_sha256"):
        v=str(evidence.get(k,""))
        if len(v)!=64 or any(c not in "0123456789abcdefABCDEF" for c in v):
            return {"pass":False,"error":"SHA_INVALID","field":k}
    body={
      "schema":SCHEMA,
      "app_id":evidence["app_id"],
      "screen_id":evidence["screen_id"],
      "approved_reference_sha256":evidence["approved_reference_sha256"],
      "runtime_render_sha256":evidence["runtime_render_sha256"],
      "comparison_method":evidence.get("comparison_method","TAKY_VISUAL_COMPARE_V1"),
      "comparison_score":evidence.get("comparison_score"),
      "threshold":evidence.get("threshold"),
      "comparison_pass":True,
      "interaction_gate_pass":evidence.get("interaction_gate_pass") is True,
      "responsive_gate_pass":evidence.get("responsive_gate_pass") is True,
      "asset_integrity_gate_pass":evidence.get("asset_integrity_gate_pass") is True
    }
    if not all([body["interaction_gate_pass"],body["responsive_gate_pass"],body["asset_integrity_gate_pass"]]):
        return {"pass":False,"error":"SUBGATE_NOT_PASS",**body}
    return {"pass":True,**body,"receipt_sha256":_hash(body)}

def issue_viewport_set(evidence: dict) -> dict:
    """Issue one existing V1 receipt per declared viewport.

    A set is an evidence bundle, not a replacement for the V1 receipt or
    human approval. Each viewport needs its own approved reference and
    independently established interaction/asset subgate results.
    """
    declared = evidence.get("required_viewports")
    pairs = evidence.get("comparison_pairs")
    if (not isinstance(declared, list) or not declared
            or any(not isinstance(v, str) or not v for v in declared)
            or len(set(declared)) != len(declared)
            or not isinstance(pairs, dict) or set(pairs) != set(declared)):
        return {"pass": False, "error": "VIEWPORT_SET_INCOMPLETE"}
    approvals = evidence.get("approved_reference_sha256_by_viewport")
    subgates = evidence.get("subgates_by_viewport")
    if (not isinstance(approvals, dict) or set(approvals) != set(declared)
            or not isinstance(subgates, dict) or set(subgates) != set(declared)):
        return {"pass": False, "error": "VIEWPORT_AUTHORITY_OR_SUBGATES_MISSING"}
    receipts = {}
    for v in declared:
        pair = pairs[v]
        gates = subgates[v]
        if not isinstance(pair, dict) or not isinstance(gates, dict):
            return {"pass": False, "error": "VIEWPORT_EVIDENCE_INVALID", "viewport": v}
        if pair.get("compared_viewport") != v or not approvals[v] or pair.get("approved_reference_sha256") != approvals[v]:
            return {"pass": False, "error": "VIEWPORT_REFERENCE_MISMATCH", "viewport": v}
        receipts[v] = issue({
            **pair, "app_id": evidence.get("app_id"), "screen_id": evidence.get("screen_id"),
            "interaction_gate_pass": gates.get("interaction_gate_pass") is True,
            "asset_integrity_gate_pass": gates.get("asset_integrity_gate_pass") is True,
            "responsive_gate_pass": pair.get("responsive_gate_pass") is True
                                 and gates.get("responsive_gate_pass") is True,
        })
    body = {"schema": "TAKY_DESIGN_GATE_VIEWPORT_EVIDENCE_BUNDLE_V1",
            "app_id": evidence.get("app_id"), "screen_id": evidence.get("screen_id"),
            "required_viewports": declared, "receipts_by_viewport": receipts,
            "owner_approval": "NOT_MEASURED"}
    return {"pass": all(r.get("pass") is True for r in receipts.values()),
            **body, "bundle_sha256": _hash(body)}

def issue_from_harness(harness: dict, context: dict) -> dict:
    """Connect the existing mechanical receipt to the existing visual issuer.

    Context must come from the product's separate reference authority and
    interaction/asset checks. This adapter does not create that evidence.
    """
    if harness.get("schema") != "TAKY_DESIGN_GATE_HARNESS_RECEIPT_V1":
        return {"pass": False, "error": "HARNESS_SCHEMA_INVALID"}
    body = {k: v for k, v in harness.items() if k != "receipt_sha256"}
    expected = hashlib.sha256(json.dumps(body, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    if expected != harness.get("receipt_sha256"):
        return {"pass": False, "error": "HARNESS_RECEIPT_HASH_MISMATCH"}
    if harness.get("verdict") != "PASS" or harness.get("mode") != "EXECUTE":
        return {"pass": False, "error": "HARNESS_NOT_PASS_EXECUTE"}
    # Bind the separately supplied context to the exact reviewed specification
    # and target artifact. The caller must obtain authority/subgate evidence
    # from its existing product owners; a hash alone is not approval.
    for key in ("spec_sha256", "artifact_sha256"):
        value = harness.get(key)
        if (not isinstance(value, str) or len(value) != 64
                or any(c not in "0123456789abcdefABCDEF" for c in value)
                or context.get(key) != value):
            return {"pass": False, "error": "CONTEXT_TARGET_MISMATCH", "field": key}
    if harness.get("reference_kind") != "approved":
        return {"pass": False, "error": "APPROVED_REFERENCE_REQUIRED"}
    coverage = harness.get("quality_evidence") or {}
    if coverage.get("status") != "COMPLETE":
        return {"pass": False, "error": "VIEWPORT_SET_INCOMPLETE"}
    pairs = harness.get("design_gate_receipt_evidence_by_viewport")
    if not isinstance(pairs, dict):
        return {"pass": False, "error": "VIEWPORT_EVIDENCE_MISSING"}
    return issue_viewport_set({
        "app_id": context.get("app_id"), "screen_id": context.get("screen_id"),
        "required_viewports": coverage.get("required_viewports"),
        "comparison_pairs": pairs,
        "approved_reference_sha256_by_viewport": context.get("approved_reference_sha256_by_viewport"),
        "subgates_by_viewport": context.get("subgates_by_viewport"),
    })

def main() -> int:
    """Consume a persisted harness receipt; never invent missing authority."""
    import argparse
    from pathlib import Path
    ap = argparse.ArgumentParser(description="Issue viewport evidence from an existing TAKY harness receipt")
    ap.add_argument("--harness", required=True, type=Path)
    ap.add_argument("--context", required=True, type=Path,
                    help="Existing product reference and independently reviewed subgate facts")
    ap.add_argument("--out", required=True, type=Path)
    a = ap.parse_args()
    try:
        if a.out.resolve() in (a.harness.resolve(), a.context.resolve()):
            raise ValueError("output must be separate from input evidence")
        h = json.loads(a.harness.read_text(encoding="utf-8"))
        c = json.loads(a.context.read_text(encoding="utf-8"))
        if not isinstance(h, dict) or not isinstance(c, dict):
            raise ValueError("input objects required")
        result = issue_from_harness(h, c)
    except (OSError, ValueError, TypeError, KeyError) as exc:
        print(json.dumps({"pass": False, "error": "EVIDENCE_INPUT_INVALID",
                          "detail": str(exc)}, ensure_ascii=False))
        return 3
    result["harness_receipt_sha256"] = h.get("receipt_sha256")
    result["context_sha256"] = hashlib.sha256(a.context.read_bytes()).hexdigest()
    # An evidence bundle is not a release or an approval.
    a.out.parent.mkdir(parents=True, exist_ok=True)
    with a.out.open("x", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(json.dumps({"pass": result.get("pass"), "error": result.get("error"),
                      "out": str(a.out)}, ensure_ascii=False))
    return 0 if result.get("pass") is True else 3


if __name__ == "__main__":
    raise SystemExit(main())
