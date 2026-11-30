#!/usr/bin/env python3
"""TAKY UPD-003 approved storybook -> signed V2 manifest. OFFLINE, LOCAL-ONLY builder.

This is NOT a Drive uploader or publisher. It never touches the network, never
creates keys and never invents approval. It reads one locally staged release
spec plus the actually-downloaded blob bytes, verifies provenance, builds a
TAKY_ASSET_DISTRIBUTION_MANIFEST_V2, signs it with the operator's Ed25519 key,
re-verifies it with the canonical gate (no_deploy_release_gate.inspect_manifest)
and only after a full PASS writes <out> + <out-stem>.receipt.json atomically
(no overwrite). Any failure -> exit 2, JSON {"status":"HOLD","errors":[...]}.

CLI:
  approved_storybook_manifest_builder.py --input-root DIR --spec FILE
      --signing-key PEM --kid KID --out FILE.json [--test-only]
  --input-root   explicit staging root; spec and every blob must resolve inside it
  --spec         release spec JSON (inside --input-root)
  --signing-key  operator-provided unencrypted PKCS8 PEM Ed25519 PRIVATE key
                 (must be outside --input-root); public key is derived from it
  --kid          signature key id [a-zA-Z0-9_-]{1,64}; with --test-only it MUST contain
                 a test marker (e.g. "..._test_key"), in real mode it MUST NOT, so a
                 synthetic build can never be passed off under a production key id
  --out          new manifest path (*.json, outside --input-root, must not exist)
  --test-only    accept ONLY synthetic approval refs "TEST_ONLY:..." and mark the
                 build test-only in the sidecar receipt (outside the signed doc).
                 Without it (real mode) TEST/FIXTURE/SYNTHETIC refs are rejected.
                 The signed approval.evidence_ref keeps the TEST_ONLY: prefix, so editing
                 the unsigned receipt cannot relabel a synthetic build as real.

Consumer compatibility (mirrors ../../ready/ready-remote-learning-content-v1.mjs
verifyManifest + validateStorybook; the Python gate PASS alone is NOT sufficient,
the test suite cross-checks every built manifest with the Node consumer):
  master_ref/source_ref = "gdrive:hns:<fileId>", distribution_ref = "gdrive:siezeall:<fileId>",
  revoked_package_ids = [], runtime contract range must include 1, image <= 4 MiB,
  storybook JSON <= 1 MiB, text fields <= 500 UTF-16 units.

Spec schema (unknown keys rejected):
  {"spec": "TAKY_APPROVED_STORYBOOK_RELEASE_SPEC_V1",
   "project": "READY_SET", "release_scope": "PUBLIC_RELEASE_SAFE",
   "package_id": ID, "package_version": ID, "effective_manifest_version": int>=1,
   "runtime_contract_min": int>=1, "runtime_contract_max": int>=min,
   "approval": {"state": "USER_APPROVED", "evidence_ref": REF,
                "approved_by": str, "approved_at": ISO8601+tz (not future)},
   "storybooks": [ exactly ONE {
      "storybook_id": ID,
      "content": {"file": RELPATH, "source": BLOB, "distribution": BLOB, "readback": BLOB},
      "images": [2..20 x {"slot_id": ID, "asset_id": ID, "file": RELPATH,
                          "mime_type": image/png|image/jpeg|image/webp,
                          "master_revision": str, "source": BLOB,
                          "distribution": BLOB, "readback": BLOB}]}]}
  BLOB = {"ref": REF, "parent_id": <folderId>, "bytes": int, "sha256": hex64}
    source.ref             "gdrive:hns:<fileId>"; distribution/readback.ref "gdrive:siezeall:<fileId>"
                           (plain "gdrive:<fileId>" is rejected)
    source.parent_id       in HNS roles 01_LEARNING|02_ARCHIGROW|03_COMMON|
                           SHARED_REFERENCE|UI_SOURCE_AUTHORITY (../OS/DRIVE_STORAGE_MAP.json)
    distribution.parent_id == SIEZEALL 03_UPDATES; readback ref/parent == distribution
    bytes/sha256 of source, distribution, readback == actual local blob
  REF (real mode) = "gdrive:<fileId>" | "C2S/<path>.json"
  RELPATH = relative POSIX path, no "..", "\\", ":", absolute or control chars.
Storybook JSON blob (consumer format, unknown keys rejected):
  {"kind": "TAKY_STORYBOOK_V1", "title": TEXT, ["storybook_id": ID (optional, == spec)],
   "pages": [2..20 x {"heading": TEXT, "body": TEXT, "image_asset_id": <image asset_id>}]}
  TEXT = non-blank str, <= 500 UTF-16 units. Every image must be referenced by a page.
"""
from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import json
import os
import re
import sys
import tempfile
from pathlib import Path, PurePosixPath
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import no_deploy_release_gate as gate  # noqa: E402  (canonical gate, unchanged)
import drive_route_resolver as route_resolver  # noqa: E402
from drive_route_resolver import resolve  # noqa: E402

SPEC_SCHEMA = "TAKY_APPROVED_STORYBOOK_RELEASE_SPEC_V1"
RECEIPT_SCHEMA = "TAKY_STORYBOOK_BUILD_RECEIPT_V1"
PROJECT = "READY_SET"
SCOPE = "PUBLIC_RELEASE_SAFE"
IMAGE_MIME = {"image/png": (b"\x89PNG\r\n\x1a\n",), "image/jpeg": (b"\xff\xd8\xff",), "image/webp": ()}
HNS_SOURCE_ROLES = ("01_LEARNING", "02_ARCHIGROW", "03_COMMON", "SHARED_REFERENCE", "UI_SOURCE_AUTHORITY")
DRIVE_ID = re.compile(r"^[A-Za-z0-9_-]{25,64}$")
REAL_EVIDENCE = re.compile(r"^(gdrive:[A-Za-z0-9_-]{25,64}|C2S/[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*\.json)$")
TEST_EVIDENCE = re.compile(r"^TEST_ONLY:[A-Za-z0-9_.:/-]{1,200}$")
SYNTHETIC_MARK = re.compile(r"test|fixture|synthetic|dummy|fake|sample|example", re.I)
AGENT_APPROVER = re.compile(r"claude|codex|gpt|bot|agent|automation|builder|system", re.I)
MIN_PAGES, MAX_PAGES = 2, 20
MAX_SPEC_BYTES = 1_000_000
MAX_KEY_BYTES = 4096
# Ready & Set consumer (ready-remote-learning-content-v1.mjs) limits.
STORYBOOK_KIND = "TAKY_STORYBOOK_V1"
CONSUMER_RUNTIME_CONTRACT = 1
CONSUMER_MAX_ASSET_BYTES = 4 * 1024 * 1024
CONSUMER_MAX_CONTENT_BYTES = 1024 * 1024
CONSUMER_MAX_TEXT = 500  # UTF-16 code units (JS String.length)
CONSUMER_MAX_EVIDENCE = 500
REF_PREFIX = {"source": "gdrive:hns:", "distribution": "gdrive:siezeall:", "readback": "gdrive:siezeall:"}
BLANK = re.compile(r"[\s﻿]*")  # superset of JS String.prototype.trim whitespace

TOP_KEYS = {"spec", "project", "release_scope", "package_id", "package_version",
            "effective_manifest_version", "runtime_contract_min", "runtime_contract_max",
            "approval", "storybooks"}
APPROVAL_KEYS = {"state", "evidence_ref", "approved_by", "approved_at"}
BOOK_KEYS = {"storybook_id", "content", "images"}
CONTENT_KEYS = {"file", "source", "distribution", "readback"}
IMAGE_KEYS = {"slot_id", "asset_id", "file", "mime_type", "master_revision", "source", "distribution", "readback"}
BLOB_KEYS = {"ref", "parent_id", "bytes", "sha256"}


class BuildError(Exception):
    def __init__(self, errors: list[str]):
        super().__init__(", ".join(errors))
        self.errors = sorted(set(errors))


def _no_dup_object(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise ValueError("DUPLICATE_JSON_KEY")
        out[key] = value
    return out


def _reject_constant(name):
    raise ValueError("NON_FINITE_JSON")


def load_json_bytes(raw: bytes) -> Any:
    return json.loads(raw.decode("utf-8"), object_pairs_hook=_no_dup_object, parse_constant=_reject_constant)


def _is_int(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def _timestamp(value: Any) -> dt.datetime | None:
    if not isinstance(value, str):
        return None
    try:
        when = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return when if when.tzinfo is not None else None


def safe_blob_path(root: Path, rel: Any, code: str) -> Path:
    """Resolve RELPATH strictly inside root (no traversal, no symlink escape)."""
    if (not isinstance(rel, str) or not rel or len(rel) > 255 or "\\" in rel or ":" in rel
            or any(ord(c) < 32 for c in rel) or rel.startswith("/")):
        raise BuildError([code + "_PATH_UNSAFE"])
    parts = PurePosixPath(rel).parts
    if not parts or any(p in ("", ".", "..") for p in parts) or "/".join(parts) != rel:
        raise BuildError([code + "_PATH_UNSAFE"])
    candidate = root.joinpath(*parts)
    try:
        resolved = candidate.resolve(strict=True)
    except (OSError, RuntimeError):
        raise BuildError([code + "_FILE_MISSING"])
    if not resolved.is_relative_to(root) or candidate.is_symlink():
        raise BuildError([code + "_PATH_ESCAPES_ROOT"])
    if not resolved.is_file():
        raise BuildError([code + "_FILE_MISSING"])
    return resolved


def read_blob(path: Path, code: str) -> bytes:
    size = path.stat().st_size
    if not 0 < size <= gate.MAX_ITEM_BYTES:
        raise BuildError([code + "_SIZE_INVALID"])
    data = path.read_bytes()
    if len(data) != size:
        raise BuildError([code + "_READ_UNSTABLE"])
    return data


def _keys(obj: Any, allowed: set[str], code: str) -> list[str]:
    if not isinstance(obj, dict):
        return [code + "_NOT_OBJECT"]
    errs = [code + "_UNKNOWN_KEY_" + k.upper() for k in obj if k not in allowed]
    errs += [code + "_MISSING_" + k.upper() for k in sorted(allowed - obj.keys())]
    return errs


def _drive_file_id(ref: Any, prefix: str) -> str | None:
    """Account-qualified Drive ref -> file id ("gdrive:hns:<id>" / "gdrive:siezeall:<id>")."""
    if isinstance(ref, str) and ref.startswith(prefix) and DRIVE_ID.fullmatch(ref[len(prefix):]):
        return ref[len(prefix):]
    return None


def _js_len(s: str) -> int | None:
    """JS String.length (UTF-16 code units); None for lone surrogates."""
    try:
        return len(s.encode("utf-16-le")) // 2
    except UnicodeEncodeError:
        return None


def _consumer_text_ok(s: Any) -> bool:
    if not isinstance(s, str) or BLANK.fullmatch(s):
        return False
    n = _js_len(s)
    return n is not None and n <= CONSUMER_MAX_TEXT and not s.strip().lower().startswith(gate.BAD_SCHEMES)


def check_provenance(item: dict, data: bytes, code: str, routes: dict, seen_ids: set[str]) -> list[str]:
    """source (HNS), distribution (SIEZEALL 03_UPDATES) and readback must all match the real bytes."""
    errs: list[str] = []
    actual_sha = hashlib.sha256(data).hexdigest()
    for leg in ("source", "distribution", "readback"):
        blob = item.get(leg)
        lc = f"{code}_{leg.upper()}"
        e = _keys(blob, BLOB_KEYS, lc)
        if e:
            errs += e
            continue
        fid = _drive_file_id(blob["ref"], REF_PREFIX[leg])
        if fid is None:
            errs.append(lc + "_REF_INVALID")
        elif fid in routes["folder_ids"]:
            errs.append(lc + "_REF_IS_FOLDER")
        if not _is_int(blob["bytes"]) or blob["bytes"] != len(data):
            errs.append(lc + "_BYTES_MISMATCH")
        if not isinstance(blob["sha256"], str) or not gate.HEX64.fullmatch(blob["sha256"]) \
                or blob["sha256"].lower() != actual_sha:
            errs.append(lc + "_SHA256_MISMATCH")
    if errs:
        return errs
    src, dist, back = item["source"], item["distribution"], item["readback"]
    if src["parent_id"] not in routes["hns_source"]:
        errs.append(code + "_SOURCE_NOT_HNS_APPROVED_ROLE")
    if dist["parent_id"] != routes["siezeall_updates"]:
        errs.append(code + "_DISTRIBUTION_NOT_SIEZEALL_03_UPDATES")
    if back["ref"] != dist["ref"] or back["parent_id"] != dist["parent_id"]:
        errs.append(code + "_READBACK_NOT_DISTRIBUTION_FILE")
    src_id = _drive_file_id(src["ref"], REF_PREFIX["source"])
    dist_id = _drive_file_id(dist["ref"], REF_PREFIX["distribution"])
    if src_id == dist_id:
        errs.append(code + "_SOURCE_EQUALS_DISTRIBUTION")
    for file_id in {src_id, dist_id}:  # compare bare file ids: account prefix must not hide reuse
        if file_id in seen_ids:
            errs.append(code + "_DRIVE_REF_REUSED")
        seen_ids.add(file_id)
    return errs


def load_routes() -> dict:
    """Read HNS/SIEZEALL folder ids from the canonical route map (fail closed if unreadable)."""
    try:
        hns_source = {resolve("hns", r)["id"] for r in HNS_SOURCE_ROLES}
        updates = resolve("siezeall", "03_UPDATES")["id"]
        m = route_resolver.load_map()
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        raise BuildError(["ROUTE_MAP_UNREADABLE"])
    if None in hns_source or not updates:
        raise BuildError(["ROUTE_MAP_INCOMPLETE"])
    folder_ids: set[str] = set()

    def walk(v):
        if isinstance(v, dict):
            for k, x in v.items():
                if isinstance(x, str) and (k in ("id", "cloud_folder_id") or k.endswith("_id")
                                           or DRIVE_ID.fullmatch(x)):
                    folder_ids.add(x)
                walk(x)
        elif isinstance(v, list):
            for x in v:
                walk(x)
    walk(m.get("final_storage_namespace"))
    walk(m.get("legacy_pre_pr210_structure"))
    walk(m.get("account_roles"))
    return {"hns_source": hns_source, "siezeall_updates": updates, "folder_ids": folder_ids}


def check_approval(approval: Any, test_only: bool, now: dt.datetime) -> list[str]:
    errs = _keys(approval, APPROVAL_KEYS, "APPROVAL")
    if errs:
        return errs or ["APPROVAL_MISSING"]
    if approval["state"] != "USER_APPROVED":
        errs.append("APPROVAL_NOT_USER_APPROVED")
    ref, who = approval["evidence_ref"], approval["approved_by"]
    if not isinstance(ref, str) or not ref.strip():
        errs.append("APPROVAL_EVIDENCE_MISSING")
    elif len(ref) > CONSUMER_MAX_EVIDENCE:
        errs.append("APPROVAL_EVIDENCE_TOO_LONG")
    elif test_only:
        if not TEST_EVIDENCE.fullmatch(ref):
            errs.append("TEST_ONLY_REQUIRES_TEST_ONLY_EVIDENCE_REF")
    else:
        if TEST_EVIDENCE.fullmatch(ref) or SYNTHETIC_MARK.search(ref):
            errs.append("APPROVAL_EVIDENCE_IS_TEST_FIXTURE")
        elif not REAL_EVIDENCE.fullmatch(ref):
            errs.append("APPROVAL_EVIDENCE_NOT_CREDIBLE")
    if not isinstance(who, str) or not who.strip():
        errs.append("APPROVER_MISSING")
    elif AGENT_APPROVER.search(who):
        errs.append("APPROVER_IS_AUTOMATION_SELF_APPROVAL")
    elif not test_only and SYNTHETIC_MARK.search(who):
        errs.append("APPROVER_IS_TEST_FIXTURE")
    when = _timestamp(approval["approved_at"])
    if when is None:
        errs.append("APPROVAL_TIMESTAMP_INVALID")
    elif when > now + dt.timedelta(minutes=5):
        errs.append("APPROVAL_TIMESTAMP_IN_FUTURE")
    return errs


def check_storybook_json(data: bytes, book_id: str, asset_ids: set[str]) -> tuple[list[str], int]:
    try:
        doc = load_json_bytes(data)
    except (ValueError, UnicodeDecodeError):
        return ["STORYBOOK_JSON_INVALID"], 0
    if not isinstance(doc, dict):
        return ["STORYBOOK_NOT_OBJECT"], 0
    # storybook_id is the only optional key (intentionally allowed; must equal the spec id).
    allowed = {"kind", "title", "pages"} | ({"storybook_id"} if "storybook_id" in doc else set())
    errs = _keys(doc, allowed, "STORYBOOK")
    if errs:
        return errs, 0
    if doc["kind"] != STORYBOOK_KIND:
        errs.append("STORYBOOK_KIND_INVALID")
    if "storybook_id" in doc and doc["storybook_id"] != book_id:
        errs.append("STORYBOOK_ID_MISMATCH")
    if not _consumer_text_ok(doc["title"]):
        errs.append("STORYBOOK_TITLE_INVALID")
    pages = doc["pages"]
    if not isinstance(pages, list) or not MIN_PAGES <= len(pages) <= MAX_PAGES:
        return errs + ["STORYBOOK_PAGE_COUNT_INVALID"], 0
    used: set[str] = set()
    for i, page in enumerate(pages):
        pc = f"PAGE_{i + 1}"
        e = _keys(page, {"heading", "body", "image_asset_id"}, pc)
        if e:
            errs += e
            continue
        aid = page["image_asset_id"]
        if not isinstance(aid, str) or aid not in asset_ids:
            errs.append(pc + "_ASSET_NOT_A_SLOT")
        else:
            used.add(aid)
        if not _consumer_text_ok(page["heading"]):
            errs.append(pc + "_HEADING_INVALID")
        if not _consumer_text_ok(page["body"]):
            errs.append(pc + "_BODY_INVALID")
    if not errs and used != asset_ids:
        errs.append("IMAGE_NOT_REFERENCED_BY_PAGE")
    return errs, len(pages)


def _image_magic_ok(mime: str, data: bytes) -> bool:
    if mime == "image/webp":
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    return any(data.startswith(m) for m in IMAGE_MIME[mime])


def load_private_key(key_path: Path, root: Path):
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
    try:
        resolved = key_path.resolve(strict=True)
    except (OSError, RuntimeError):
        raise BuildError(["SIGNING_KEY_MISSING"])
    if resolved.is_relative_to(root):
        raise BuildError(["SIGNING_KEY_INSIDE_INPUT_ROOT"])
    if not resolved.is_file() or not 0 < resolved.stat().st_size <= MAX_KEY_BYTES:
        raise BuildError(["SIGNING_KEY_MALFORMED"])
    try:
        key = serialization.load_pem_private_key(resolved.read_bytes(), password=None)
    except Exception:
        raise BuildError(["SIGNING_KEY_MALFORMED"])
    if not isinstance(key, Ed25519PrivateKey):
        raise BuildError(["SIGNING_KEY_NOT_ED25519"])
    pub = key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    return key, pub


def build(input_root: str, spec_path: str, key_path: str, kid: str, out_path: str,
          test_only: bool = False, now: dt.datetime | None = None) -> dict:
    now = now or dt.datetime.now(dt.timezone.utc)
    root = Path(input_root).resolve(strict=True) if Path(input_root).is_dir() else None
    if root is None:
        raise BuildError(["INPUT_ROOT_MISSING"])
    if not isinstance(kid, str) or not gate.KEYID.fullmatch(kid):
        raise BuildError(["KID_INVALID"])
    out = Path(os.path.abspath(out_path))
    receipt_path = out.with_name(out.stem + ".receipt.json")
    if out.suffix.lower() != ".json":
        raise BuildError(["OUTPUT_NOT_JSON"])
    if not out.parent.is_dir():
        raise BuildError(["OUTPUT_DIR_MISSING"])
    if out.parent.resolve().is_relative_to(root):
        raise BuildError(["OUTPUT_INSIDE_INPUT_ROOT"])
    if out.exists() or receipt_path.exists():
        raise BuildError(["OUTPUT_EXISTS_REPLAY_BLOCKED"])

    sp = Path(spec_path).resolve(strict=False)
    if not sp.is_relative_to(root) or not sp.is_file():
        raise BuildError(["SPEC_OUTSIDE_INPUT_ROOT_OR_MISSING"])
    if sp.stat().st_size > MAX_SPEC_BYTES:
        raise BuildError(["SPEC_TOO_LARGE"])
    try:
        spec = load_json_bytes(sp.read_bytes())
    except (ValueError, UnicodeDecodeError):
        raise BuildError(["SPEC_JSON_INVALID"])

    errs = _keys(spec, TOP_KEYS, "SPEC")
    if errs:
        raise BuildError(errs)
    if spec["spec"] != SPEC_SCHEMA:
        errs.append("SPEC_SCHEMA_MISMATCH")
    if spec["project"] != PROJECT:
        errs.append("PROJECT_NOT_READY_SET")
    if spec["release_scope"] != SCOPE:
        errs.append("SCOPE_NOT_PUBLIC_RELEASE_SAFE")
    for k in ("package_id", "package_version"):
        if not gate.valid_id(spec[k]):
            errs.append(k.upper() + "_INVALID")
    lo, hi, gen = spec["runtime_contract_min"], spec["runtime_contract_max"], spec["effective_manifest_version"]
    if not (_is_int(lo) and _is_int(hi) and 1 <= lo <= hi):
        errs.append("RUNTIME_CONTRACT_INVALID")
    elif not lo <= CONSUMER_RUNTIME_CONTRACT <= hi:
        errs.append("RUNTIME_CONTRACT_EXCLUDES_READY_CONSUMER_V1")
    if not (_is_int(gen) and gen >= 1):
        errs.append("GENERATION_INVALID")
    errs += check_approval(spec["approval"], test_only, now)
    # Key-id labelling: a synthetic build can never be signed under a production-looking kid.
    if test_only and not SYNTHETIC_MARK.search(kid):
        errs.append("TEST_ONLY_KID_NOT_MARKED")
    if not test_only and SYNTHETIC_MARK.search(kid):
        errs.append("KID_IS_TEST_FIXTURE")
    books = spec["storybooks"]
    if not isinstance(books, list) or not books:
        raise BuildError(errs + ["STORYBOOK_MISSING"])
    if len(books) != 1:
        raise BuildError(errs + ["MULTI_BOOK_UNSUPPORTED"])
    book = books[0]
    e = _keys(book, BOOK_KEYS, "BOOK")
    if e:
        raise BuildError(errs + e)
    if not gate.valid_id(book["storybook_id"]):
        errs.append("STORYBOOK_ID_INVALID")
    images = book["images"]
    if not isinstance(images, list) or not MIN_PAGES <= len(images) <= MAX_PAGES:
        raise BuildError(errs + ["IMAGE_COUNT_INVALID"])

    routes = load_routes()
    seen: set[str] = set()
    assets: list[dict] = []
    for i, img in enumerate(images):
        code = f"IMAGE_{i}"
        e = _keys(img, IMAGE_KEYS, code)
        if e:
            errs += e
            continue
        if not gate.valid_id(img["slot_id"]) or not gate.valid_id(img["asset_id"]):
            errs.append(code + "_ID_INVALID")
        if img["mime_type"] not in IMAGE_MIME:
            errs.append(code + "_MIME_NOT_IMAGE")
            continue
        if not isinstance(img["master_revision"], str) or not img["master_revision"].strip():
            errs.append(code + "_MASTER_REVISION_MISSING")
        try:
            data = read_blob(safe_blob_path(root, img["file"], code), code)
        except BuildError as ex:
            errs += ex.errors
            continue
        if len(data) > CONSUMER_MAX_ASSET_BYTES:
            errs.append(code + "_EXCEEDS_CONSUMER_SIZE_LIMIT")
        if not _image_magic_ok(img["mime_type"], data):
            errs.append(code + "_MAGIC_MISMATCH")
        e = check_provenance(img, data, code, routes, seen)
        errs += e
        if e:
            continue
        sha = hashlib.sha256(data).hexdigest()
        assets.append({
            "slot_id": img["slot_id"], "asset_id": img["asset_id"],
            "master_ref": img["source"]["ref"], "master_revision": img["master_revision"],
            "source_sha256": sha, "distribution_ref": img["distribution"]["ref"],
            "distribution_sha256": sha, "readback_sha256": sha, "bytes": len(data),
            "mime_type": img["mime_type"], "release_scope": SCOPE,
            "consumer_apps": [PROJECT], "status": "APPROVED_FOR_DISTRIBUTION"})

    asset_ids = {a["asset_id"] for a in assets}
    content = book["content"]
    contents: list[dict] = []
    page_count = 0
    e = _keys(content, CONTENT_KEYS, "CONTENT")
    if e:
        errs += e
    else:
        try:
            data = read_blob(safe_blob_path(root, content["file"], "CONTENT"), "CONTENT")
        except BuildError as ex:
            errs += ex.errors
        else:
            if len(data) > CONSUMER_MAX_CONTENT_BYTES:
                errs.append("CONTENT_EXCEEDS_CONSUMER_SIZE_LIMIT")
            e = check_provenance(content, data, "CONTENT", routes, seen)
            se, page_count = check_storybook_json(data, book["storybook_id"], asset_ids)
            errs += e + se
            if not e:
                sha = hashlib.sha256(data).hexdigest()
                contents.append({
                    "entry_id": book["storybook_id"], "source_ref": content["source"]["ref"],
                    "distribution_ref": content["distribution"]["ref"], "source_sha256": sha,
                    "distribution_sha256": sha, "readback_sha256": sha, "bytes": len(data),
                    "mime_type": "application/json", "release_scope": SCOPE})
    if errs:
        raise BuildError(errs)

    key, pub = load_private_key(Path(key_path), root)
    manifest = {
        "schema": gate.SCHEMA, "package_id": spec["package_id"], "package_version": spec["package_version"],
        "source_authority": gate.SOURCE, "distribution_authority": gate.DISTRIBUTION,
        "kind": "LEARNING_CONTENT",
        "generated_at": now.astimezone(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "effective_manifest_version": gen, "runtime_contract_min": lo, "runtime_contract_max": hi,
        "consumer_apps": [PROJECT], "required_slots": [a["slot_id"] for a in assets],
        "revoked_package_ids": [],  # consumer requires the (signed) array; revocation is not built here
        "assets": assets, "content_entries": contents,
        "storybook": {"storybook_id": book["storybook_id"], "page_count": page_count},
        "approval": dict(spec["approval"]),  # copied verbatim from operator input; never synthesized
    }
    manifest["signature"] = {"alg": "Ed25519", "kid": kid,
                             "value": base64.b64encode(key.sign(gate.canonical(manifest))).decode("ascii")}
    gate_errors = gate.inspect_manifest(manifest, public_keys={kid: pub})
    if gate_errors:
        raise BuildError(["GATE_" + x for x in gate_errors])

    body = json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True, allow_nan=False).encode("utf-8")
    receipt = {
        "receipt": RECEIPT_SCHEMA, "test_only": bool(test_only),
        "mode": "TEST_ONLY_SYNTHETIC_NOT_FOR_RELEASE" if test_only else "OPERATOR_LOCAL_BUILD",
        "manifest_file": out.name, "manifest_sha256": hashlib.sha256(body).hexdigest(),
        "package_id": spec["package_id"], "package_version": spec["package_version"],
        "kid": kid, "public_key_b64": base64.b64encode(pub).decode("ascii"),
        "gate": "no_deploy_release_gate.inspect_manifest", "gate_errors": [],
        "consumer_compat": "PYTHON_MIRROR_ONLY_NODE_VERIFYMANIFEST_NOT_RUN_BY_BUILDER",
        "status": "LOCAL_MANIFEST_BUILT_NOT_PUBLISHED",
        "remote_written": False, "github_push": False, "netlify_deploy": False, "published": False}
    rbody = json.dumps(receipt, ensure_ascii=False, indent=2, sort_keys=True).encode("utf-8")
    _atomic_create(out, body)
    try:
        _atomic_create(receipt_path, rbody)
    except BaseException:
        out.unlink(missing_ok=True)
        raise
    return {**receipt, "manifest_path": str(out), "receipt_path": str(receipt_path)}


def _atomic_create(dest: Path, data: bytes) -> None:
    """Write tmp + fsync, then hard-link into place: fails (never overwrites) if dest exists."""
    fd, tmp = tempfile.mkstemp(prefix=".tmp-", suffix=".part", dir=str(dest.parent))
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        try:
            os.link(tmp, dest)
        except FileExistsError:
            raise BuildError(["OUTPUT_EXISTS_REPLAY_BLOCKED"])
    finally:
        try:
            os.unlink(tmp)
        except OSError:
            pass


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Offline approved-storybook V2 manifest builder (never publishes).")
    p.add_argument("--input-root", required=True)
    p.add_argument("--spec", required=True)
    p.add_argument("--signing-key", required=True)
    p.add_argument("--kid", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--test-only", action="store_true")
    a = p.parse_args(argv)
    try:
        result = build(a.input_root, a.spec, a.signing_key, a.kid, a.out, test_only=a.test_only)
        code = 0
    except BuildError as ex:
        result, code = {"status": "HOLD", "errors": ex.errors}, 2
    except (OSError, ImportError, ValueError) as ex:  # e.g. un-encodable (lone surrogate) strings
        result, code = {"status": "HOLD", "errors": [type(ex).__name__.upper()]}, 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return code


if __name__ == "__main__":
    raise SystemExit(main())
