---
name: taky-design-gate
description: TAKY design gate for UI, web pages and HTML slides. Use when building or revising a screen, landing page, app UI or HTML/PPT deck in a TAKY project, or when asked to review design quality, remove the "AI look", or check a design before handoff. Runs DESIGN.md spec → 2-sample pilot → freeze → real-browser render loop → receipt, per MASTER/UI_REFERENCE_PROTOCOL.md §20 (DGC-01..34).
---

# TAKY Design Gate

Owner rule: `MASTER/UI_REFERENCE_PROTOCOL.md` §20 (TKY-UIREF-001). This skill is the procedure; the rule wins on conflict.
Core: **criteria + context + feedback**. Rules alone don't fix design; looking at the real render does.

`REFERENCE != AUTHORITY` · `TOKEN MATCH != DESIGN PASS` · `EXPORT SUCCESS != EDITABLE PASS` · `CODE DONE != VALUE DELIVERED`

## 00. Read the project's contract first (DGC-22)
Find and read the project's screen contract, design-gate review and approved visual direction before proposing anything. List each required element; every candidate must keep all of them unless the USER approved a contract change.

## 00a. User outcome and scope lock (existing DG-00/02, DGC-22/23/32; procedure refinement)
The goal is a better real user experience, not a green gate or a new feature backlog. Before selecting cases or tools, identify the product owner, actual actor, entry point, user task, observable completion, device/input context, approved reference, functions and visual identity to preserve. Record the current friction and expected improvement. For shared-gate work, product screens are bounded evidence of transferability: send domain defects to their existing owner, do not absorb the product roadmap.
Use the existing DESIGN.md / project contract and task record; do not create a second gate or master. If required authority is missing, preserve the original and label the proposed design EXPLORE or HOLD; do not imply approval.

### Execute the existing design cycle, not a series of reports
Use the actual user's job and existing detailed plan as the work boundary. Read the current decision and prior outcomes, then perform the linked case analysis, concrete design, implementation and meaningful before/after review in that order. Continue through feasible corrective work without requiring the user to reissue a go-ahead after each minor result. Only stop for required owner approval, a genuine external blocker or the end of the authorized scope. Document a material design choice in the existing DESIGN.md before editing the UI: structure, intended device, visual hierarchy, token roles, state and action, failure recovery and the specific code region to change. Then implement and visually inspect it. A mechanical receipt, screenshot count, or repeated unchanged test cannot substitute for a usable design.
Compare actual results across the eight established quality dimensions individually (improved / equivalent / regressed / not measured), with one concrete observation per dimension and material tradeoffs. Do not conflate a mechanically valid prototype with proven user outcome or product adoption. Preserve existing approval and required pilot stops.

### Product adaptation before implementation (DGC-22/23/30/32/33)
Start with the actual product's existing screen and domain contract, not a dashboard template. Record the authoritative revision and required entry paths, role boundaries, approved identity, device envelope, and state transitions. Compare the common pattern with the existing product: PRESERVE / ADOPT / ADJUST / HOLD / REJECT / CONFLICT (applicability N/A is separate), with the concrete reason and evidence. A generic sample may never displace a stronger existing interaction. If product authority is candidate-only, record that explicitly.
- Financial and capture tasks: preserve fast handling of sufficiently certain inputs and selective review of ambiguous/high-risk items. Distinguish actual saved, pending review, suspected duplicate, and confirmed duplicate according to the product's real rules; do not insert confirmation into every routine action.
- Child and world-first tasks: preserve the required direct learning paths, approved character/world identity, and actual resume state. A generic list or map selector is not a replacement for a real lesson entry. Preserve a clear guided next lesson/resume entry separately from optional world/library exploration; for beginning readers and non-readers use age-appropriate visible cues and functional audio guidance with a usable fallback. Do not infer voice-input effectiveness from a read-aloud example or treat a map reward as independently verified mastery. Apply the product's tablet/orientation/scroll/touch requirements, not the phone demo's layout.
- Operational tasks: distinguish source freshness, successful reread of unchanged data, transient failure, and lost authorization. Preserve previously authorized data on a transient error when policy permits; clear restricted data when authorization is explicitly lost. Never equate a reread with execution or publication.
If the existing product is better than the template on a criterion, improve the shared guidance from that evidence instead of redesigning the product. Record fixture, component, full-app, real-device, and real-user evidence separately. A Git revision inspected for the design contract is not proof of the revision that produced an existing build. Bind the runtime artifact to its known build identity (or mark UNKNOWN), source/design revision, viewport, role and data/authentication environment. Do not relabel a dev preview or an authenticated component fixture as a production flow.

## 0a. Cases (DGC-31, DGC-32)
- Grade every case: `APP_CAPTURE` / `OFFICIAL_SCREENSHOT` / `OFFICIAL_GUIDE` count; store art, ads and device mock-ups are `MARKETING` and do not count.
- Pick cases that match the screen's structure, age band and input mode (touch / voice). Include at least one Korean case. Learning products also cite public education material (교육부, 평가원, 누리과정, EBS).
- Write each case as **observed** vs **interpreted**. Do not say "case-based" unless a non-MARKETING case supports the decision.

## 0. Mode (DGC-01)
- Approved direction + token manifest exist → `EXECUTE`.
- Otherwise → `EXPLORE`. Output is `PILOT_FIXTURE_ONLY` and never ships until the user picks a direction.
- Write the mode into DESIGN.md `taky.mode`.

## 0b. Replica study (EXPLORE)
To learn from a reference product, run the replica skills: `replica-recon` (screens, flows, components, data model) → `replica-design` (measured tokens) → build a replica → `replica-diff` (layout score ≥ 90 shows the structure was understood). Then take it apart: what works, what users complain about (`replica-entrepreneur`), and what TAKY's bar requires.
The replica is PILOT_FIXTURE_ONLY. The result is a new design that clears the TAKY bar and beats the replica on named axes. Rule: §20.1d.

## 0c. Skill selection and case-to-improvement
Use the existing approved replica skills for structural reverse engineering. When supported by inspected public sources, consider frontend-design for art direction, UI UX Pro Max for exploration, web-design-guidelines for interaction/accessibility critique, Hallmark for visual critique, and Emil design engineering for motion/feedback. These are role-specific references, not automatic installations or authority; existing third-party approval limits remain. Do not apply every skill or replace product tokens/characters.
For each material decision record observed case evidence, target match, useful pattern, limitation/rejected pattern, concrete change and outcome to compare. Case citation or a copied attractive surface is not proof of improvement. Korean SEED component states and the Education Ministry curriculum are examples of OFFICIAL_GUIDE evidence; separate component guidance, education content authority, actual age-matched app behavior and demonstrated learning outcome. Explain the next concrete learning activity and distinguish preview, selection, start, progress and achievement. Do not treat curriculum guidance or promotional material as measured product usability.

## 1. Spec: DESIGN.md (DGC-02, DGC-18)
Use the google-labs-code/design.md format (YAML tokens + prose). It must contain:
- `colors` and `typography` tokens (fontFamily named explicitly; Korean text names Pretendard / Noto Sans KR or the project font, DGC-19).
- `## Layout` (composition rules, not just values).
- `## Do's and Don'ts` with real prohibitions: colors/gradients/shadows/icons not in the spec, generic defaults (see the frontend-design tells), gradient-clipped text and mask-image (print-unsafe).
- `characters.per_screen: [{screen, max, roles[]}]` when the app has characters (DGC-34). A character is not button decoration.
- `taky:` block: `mode`, `design_system_id`, `version`, `source_commit` (required in EXECUTE). Brand DESIGN.md files copied from galleries are `REFERENCE`, never authority; strip brand identity before use (§0, §6).

## 1b. Dashboards (DGC-24..30, §20.1e)
- Start from the audience-appropriate T1/T2/T3 template for dashboard design (DGC-30), after reading the existing product contract (DGC-22). Adapt or retain existing product behavior where required by that contract; choose CUSTOM only with a recorded reason under the existing DGC-30 allowance. A card grid requires a written reason. Do not remove existing required elements.
- Add a `dashboard:` block to DESIGN.md: `template`, `question`, `decision_metric`, `max_focal_points`, `max_kpis_first_viewport`, `max_filled_cta`.
- Before calling it done, check by eye: the answer sentence, the state chip and the numbers agree (DGC-26); the decision metric is the biggest number where that criterion applies (DGC-25); no two categories share an icon (DGC-29). Do not reinterpret a qualitative learning task as a numeric dashboard simply to satisfy a template. Document applicability under the existing rules.

## 2. Requirements and deletion (DGC-04, DGC-06)
- Every element needs an owner reason. No owner → candidate for removal.
- Before freeze, record `DELETION_PASS {removed[], reason, re-added[]}`. Zero removed needs a reason. Never delete safety or accessibility affordances.

## 2a. User moments and completion evidence (existing DG-02/08, DGC-23/26/33)
For the relevant primary task, walk initial/first-use, empty, waiting, invalid/error, irreversible decision, success, re-entry and connection/recovery states. Mark non-applicable states with task-specific reasons; add partial/stale/permission states where needed. Explain disabled actions and next steps; keep input on recoverable errors; distinguish processing from saved, unknown from zero, and success from partial failure. On a meaningful commit, compare current vs proposed values and scope where needed; make the outcome visible and verifiable. Do not require a confirmation step for every reversible low-risk action.
Exercise before state -> real action -> meaningful changed result -> persistence/reopen or recovery when relevant. An existing label, click alone, static screenshot, fake success, or fixture response does not prove a real saved outcome. Identify evidence class (fixture / real browser / real data / device / user) and the unverified boundary. Reuse the real product, not a mock dashboard.

## 3. Pilot (DGC-05, DGC-21)
- EXPLORE: show ≥3 materially different candidates (IA, hierarchy, palette role, type scale, component set or density class). State the cost budget first.
- Follow the existing **2 representative samples first** pilot requirement; select meaningful content/task states matching the product and declared device, not just the cover/hero. For documents/slides use a diagram/table and numbers/charts; for interactive apps use existing representative tasks and their reachable screens, without replacing real product functions with those examples. Do not generate the rest until the user confirms.
- Then fix the rules: title position/size, page number, background/accent (one accent use per screen), fonts and minimum size, margins/spacing, diagram border/radius/fill.

## 4. Freeze (DGC-07, DGC-08)
Freeze = DESIGN.md hash + render-level reference screenshot hash. Handoffs (Claude Design → Claude Code, or between agents) carry this `spec_sha256`. Without it, do not start implementation.

## 5. Build → see → fix loop (DG-08)
Run the harness after each meaningful change, at least 2 loops. Compare actual deltas and fix the highest-impact defect. Unchanged repeated runs do not count as improvement loops. Preserve the existing pilot requirements and record unresolved items:

```bash
python3 ENFORCEMENT/design_gate_harness.py --design DESIGN.md --target <file-or-url> --out <dir>
```

Slides: add `--viewports '[{"id":"slide","width":1920,"height":1080}]'`. Native app or other form factors: declare their own viewports (DGC-16).
Read the screenshots in `<dir>` yourself, including `<viewport>.first.png` (what the user actually sees first; the full-page shot paints fixed bars mid-page). Fix the most severe issue first, then rerun.
Compare with a reference screenshot: `--reference <dir>/desktop.png` (file name = viewport id). Replica stage uses the original; result stage uses the approved TAKY reference. For improvement against an earlier candidate use --reference-kind previous: report the measured delta without treating mere change as approved-reference failure. It cannot issue approved parity evidence. This is an execution distinction, not a new approval rule.
Exit 0 PASS / 1 FAIL / 3 HOLD. HOLD = harness or environment problem, so fix the harness, do not call the product failed.
For interactive checks (click, input, state), use the Playwright MCP from `.mcp.json` if it is connected.
Flow (DGC-33): when a control or entry point changed, render every screen one tap away from it at each viewport and list them in the report. One screen alone never passes.

For each changed task preserve a matched before/after comparison (product revision, dataset, viewport, scroll region, task state). Full-page pixels can hide an inner scroller; capture the relevant visible region after the actual action. Retain each viewport/state result rather than overwriting it. Compare hierarchy, visual identity, legibility, accessibility, task completion, effort and failure recovery against the existing approved product and matched cases. A pixel delta or automated PASS alone does not establish improvement. Read the existing harness receipt quality_evidence: COMPLETE means only the declared initial-render viewport comparison was measured, not task states, quality, or approval. PARTIAL and NOT_MEASURED identify omitted viewports. A visual receipt must use the runtime hash of the actual compared viewport, not the first render. Record improved / unchanged / regressed / not measured with evidence and a concrete correction for regressions. Use the existing gate receipt and reviewer; no second engine.

## 5a. Product consumption of the common gate
Use the exact common candidate/approved revision on the executor, not a stale installed copy. The product's existing routing file and preflight remain the authority for whether changes are allowed. Preserve its screen IDs, contract, visual identity, role and original-asset requirements. A product-specific DESIGN.md is an implementation projection of its existing contract, not a new design authority. If the source or approved token manifest is missing, remain EXPLORE/HOLD; do not invent tokens or freeze a sample.
Invoke the one common harness from the product task, with the actual target and declared viewports. Keep the receipt next to the task evidence; the product is not considered to consume the gate merely because this skill is installed.
For multi-viewport final comparison, after independent interaction/asset review and verified reference authority, use the existing issuer (read-only inputs, separate output):
\`\`\`bash
python3 ENFORCEMENT/design_gate_receipt.py --harness <receipt.json> --context <reviewed-product-context.json> --out <new-viewport-evidence.json>
\`\`\`
Context contains app_id, screen_id, exact spec_sha256 and artifact_sha256, approved_reference_sha256_by_viewport, and subgates_by_viewport. These are supplied by the existing product authority and reviewer; do not derive approval from the harness, self-compare a screenshot, invent a reference, or set unverified subgates true. Missing artifact identity (including an unbound remote URL), incomplete coverage, non-EXECUTE or non-PASS receipt stays HOLD. A successful bundle remains separate from USER approval and release. SAVEY's existing preflight and provisional composite authority are not replaced; Play Camp's existing tablet/Golden contract is not promoted; TAKY MOBILE retains its owner and authorization rules.

## 6. Independent review
Hand the receipt plus screenshots to the `design-gate-reviewer` agent. It never sees your reasoning, only the artifacts.

## 7. Report
Report verdict, mode/claim ceiling, failed sub-receipts, rendered screen list (DGC-33), case grades (DGC-31), DELETION_PASS, frozen reference hash and receipt path. A run missing any of these is not done.
Route: image generation → Codex; ElevenLabs → voice only. Paid calls need USER approval each time. Keep these separate: harness PASS ≠ approved-reference visual compare (`ENFORCEMENT/design_gate_receipt.py`) ≠ user approval ≠ released.

## Limits
- GENERIC_TELLS is advisory. Taste is judged by a reviewer, not by a regex (DGC-12).
- The harness checks the mechanical parts only: overflow per viewport, off-token colors, font actually rendered, print-unsafe CSS, PDF produced, minimum text size and target size. FIRST_VIEWPORT (filled CTAs, text under fixed bars at scroll end) and PREMIUM (SAVEY PG01–PG12 port) are ADVISORY.
- Third-party: only replica-skill is vendored (MIT, USER-approved 2026-11-06 for replica study). Others stay on hold (RVR-121).
