# Dashboard templates (DGC-30)

`MASTER/UI_REFERENCE_PROTOCOL.md` §20.1e. Status: `PILOT_FIXTURE_ONLY` (EXPLORE). Pick by audience, then replace tokens, copy and art with the app's approved ones.

| File | Audience | Question it answers | Decision metric |
|---|---|---|---|
| `t1-decision.html` | Parent / household money (SAVEY-type) | Are we on plan this month? | Money left, with month-pace marker |
| `t2-world-hub.html` | Child (Play Camp / Hide hub type) | Where do I go today? | Next place on the trail; lanterns 7/12 |
| `t3-ops-board.html` | Operations / Taky | What do I need to decide now? | Decisions waiting; per-app ladder IMPLEMENTED → VERIFIED → DEVICE → RELEASED |

All numbers and T3 rows are illustrative synthetic data, not live app or operations status.

Check one:

```bash
python3 ENFORCEMENT/design_gate_harness.py --design .claude/skills/taky-design-gate/templates/dashboard/t1-decision.DESIGN.md \
  --target .claude/skills/taky-design-gate/templates/dashboard/t1-decision.html --out /tmp/t1 \
  --viewports '[{"id":"phone","width":390,"height":844}]'
```

Harness PASS is mechanical only. The reviewer still checks DGC-25 (decision metric largest), DGC-26 (statement and numbers agree) and DGC-29 (one symbol, one meaning).

## Task and state design before coding

The three DESIGN.md files now specify audience, question, task completion, retained product identity, composition and state-by-state behavior. Read this contract before adapting the template. The existing HTML samples now implement a bounded interactive demonstration: T1 reviews a synthetic uncertain expense (validation, preview, simulated outcome, reset); T2 selects a place and opens a preview using native buttons; T3 opens and closes a synthetic decision detail. None connects to an app store, financial service, lesson engine, or real operations. A sample interaction is not evidence of a completed real user task. Other state designs remain requirements for product adaptations, not implemented sample capabilities. In the browser replay, desktop T2 placed the CTA partly below the initial viewport, T1 confirmation omitted the entered amount, and T3 mobile table did not explain horizontal navigation. The candidate was corrected by fitting the map within the initial viewport, displaying the original/proposed amount and budget warning, and retaining the task-name column with a scroll hint. These are sample-specific changes, not a rule that every primary CTA must always fit above the fold.

Review each pattern against the project's approved design and DGC-31/32 evidence. Keep the actor, entry, before/after state, data class, viewport/region, preserved functions, actual action/result and failure recovery together. A single design score cannot establish user value. Adapt T1/T2/T3 by purpose rather than copying colors or layout mechanically; use CUSTOM where the existing approved product requires it.

For mechanical comparison, the candidate harness accepts a single viewport-named reference PNG or a directory containing each viewport's reference PNG. Read quality_evidence and per-viewport comparison_pairs; COMPLETE refers only to initial-render comparison coverage, not user-task coverage, visual approval or release. Task-state screenshots and real interaction evidence still need independent review.

Case guidance: GOV.UK Check answers (https://design-system.service.gov.uk/patterns/check-answers/) and validation recovery (https://design-system.service.gov.uk/patterns/validation/) informed the T1 review and repair flow; WAI APG button and disclosure patterns (https://www.w3.org/WAI/ARIA/apg/patterns/button/ and https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) informed native controls and expanded state. These are official guidance, not product-user research or an approved visual authority. T2 retains its map but exposes readable native controls rather than relying on an SVG role alone. T3 permits inspection, not execution, to preserve approval boundaries.

## Product evidence and adaptation (2026-11-30)
- SAVEY c7f8c6d, approved-screen-contract.ts and capture-review.ts: selectively review ambiguous records; preserve the actual exact/loose duplicate distinction and existing capture channels. T1 is an example of ambiguous review, not a mandate to confirm every record.
- Play Camp 799c00b, App.tsx Hub and tablet screen contract: preserve world ribbon, Crew slot, central orientation, direct Hangul quick play, story portals, zone paths and actual resume state. The tablet contract inspected is a candidate, not Golden approval. T2 is a pattern reference, not the product's tablet layout.
- TAKY MOBILE 1bbcca3, admin-progress.mjs and styles.css: actual component replayed on Chromium with a synthetic fixture and intercepted endpoint at 390 and 1280. Confirmed stale source notice, same-snapshot feedback, transient failure retaining previously displayed data and retry, and explicit authorization loss removing it. No real authentication, deployment or full-app validation. Prefer this stronger existing state handling to a generic static example.
Official reference guidance: Apple HIG feedback/writing (contextual feedback), GOV.UK check answers/service error (relevant review and answer retention), Carbon empty/loading patterns (distinct data states). These are general guidance, not product authority.

## Actual-product replay observations (2026-11-30)
SAVEY's existing dev preview rendered the pastel/clay home and the quick-record entry: frequently used records, voice, receipt, capture, manual input. Preserve the differentiated input options and familiar art; the lower manual-input path is outside the first mobile viewport in the captured state, and the generic save-confirmation copy needs channel-specific reconciliation against the applicable product contract. No capture-to-save or real ledger outcome was exercised. Its existing production build could not initialize without its session endpoint in the isolated environment. Do not call that a production defect.
Play Camp's existing local build rendered the 12-step intro and the Crew introduction/selection at 1024x768, with no document scroll and actual 54px primary controls. The step counter, names/roles and selection prerequisite are meaningful guidance: preserve them. The test stopped at Crew selection; the complete intro, lesson entry, continuity and runtime build revision remain unverified. Do not replace this product with the generic T2 map.
Use these as evidence for product-specific adaptation, not as a global approval or as a mandate to edit these products. Keep source identity, build identity, observed state and claim boundaries distinct.

## Korean case evidence and limits (2026-11-30)
- OFFICIAL_GUIDE: Karrot SEED Action Button (https://seed-design.io/components/action-button ; https://seed-design.io/react/components/action-button). Observed: component states and emphasis are separate; loading is not automatically disabled in the React implementation. Interpretation: adapt state meaning and task-specific duplicate prevention, not brand tokens or unconditional disabling.
- OFFICIAL_GUIDE: Ministry of Education 2022 revised curriculum announcement (https://www.korea.kr/briefing/policyBriefingView.do?newsId=156544066). Observed: student agency, foundational Hangul, inquiry and feedback. Interpretation: T2 selection should communicate the specific next activity and preserve choice; previews must not imply learned progress. This is educational guidance, not evidence of external product usability.
- Existing Korean product captures (internal APP_CAPTURE with declared fixture/build limitations): SAVEY input entry, Play Camp introduction/Crew selection, TAKY MOBILE component. Use as counterexamples to generic template copying. External age-matched learning-app capture, actual learner evaluation, and full task completion are still missing. Existing template mode is EXPLORE / PILOT_FIXTURE_ONLY; no claim of satisfying the three-candidate product selection requirement or approval.

## Independent review corrections (candidate)
T1 quick record is primary; contextual review of an uncertain fixture excludes pending amounts from the available budget. T2 map pointer selection and 54px native controls coexist; actual lesson start and non-reader/voice-first support are product responsibilities, not simulated here. Use canonical delta terms; no new authority or approval.


## Matched early-learning cases and real-product use (2026-11-30)

| Evidence / source | Structure, age and input fit | Observed guidance | ADJUST / PRESERVE and limitations |
|---|---|---|---|
| Khan Academy Kids, official parent onboarding https://khankids.zendesk.com/hc/en-us/articles/360006764812-Parent-and-Home-Account-Users-Getting-Started-and-creating-an-account-with-Khan-Academy-Kids | Home / library; ages 2–8; touch, guide audio; OFFICIAL_GUIDE | A direct personalized learning-path entry and separate library exploration; guide character offers help on demand. | Preserve direct play/resume plus exploration in child products. Character has a functional role, not decorative repetition. English-language example; no Korean speech-recognition or measured outcome claim. |
| Khan Academy Kids, books https://khankids.zendesk.com/hc/en-us/articles/4409036780955-Learn-more-about-the-books-in-the-Khan-Academy-Kids-app | Early readers; touch plus read-aloud; OFFICIAL_GUIDE | Independent reading and synchronized narration are distinct options; lesson versions include questions. | ADJUST the age/input requirement: non-readers need understandable icon/audio guidance and a usable fallback when audio is unavailable. Reading choice is not mastery. No claim that voice input is validated. |
| Reading Eggs, student navigation https://kb.readingeggs.com/start-here/4-begin-with-the-lessons | Guided map and early reading activities; touch-based progression; OFFICIAL_GUIDE | Stepwise lesson sequence, guided practice and feedback, with progress represented on the map. | ADJUST map meaning: tie visible progress to recorded activity outcome; separate direct next lesson from optional play. No claim of measured learning effect or Korean curriculum equivalence. |

These official guides are more age/structure relevant than an adult component library. They complement, not replace, the Korean SEED and public curriculum sources. The provider documents link screenshots; only the guide text was inspected in this pass. External interactive capture, original screenshot review, Korean-language voice usability and learner outcomes remain open. Do not relabel OFFICIAL_GUIDE as APP_CAPTURE.

Actual product consumption: the original common candidate was reconciled with ten render-PC corrections (exact base hashes). SAVEY source snapshot c7f8c6d36be35599e41bdd7f800b790208f93438 (local refs/remotes/origin/main at extraction, not a live production deployment) used its existing dev preview with no real credentials or data. Home -> quick record -> manual input was exercised at 390x844 and 1280x900; the shared harness ran the same source preview. Home findings: 10px text; SAVEY Latin absent from the *observed diagnostic spec*, not proof of a font defect. Premium radius/shadow/weight/density findings remain advisory against the approved pastel-clay identity. Preserve actual quick entry, source-dependent review policy, and original authority. The diagnostic spec is not the product's approved DESIGN.md. Product save/sync, full screen flow and final adoption remain unverified. TAKY MOBILE's actual component also produced a common harness receipt; 11px text and delayed access to results are owner review candidates, not a mandate to replace the UI.


## STEP 02/03 — decision-linked design refinement (2026-11-30)
Design intention is a distinct useful experience for each audience, not three skins of one component grid. Existing T1/T2/T3 are examples in EXPLORE; no product identity or approval changes.

| External source and inspected mechanism | Adopt / reject / limitation | Concrete implementation and evaluation |
|---|---|---|
| Anthropic frontend-design (https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md): design thinking starts with subject, audience, single job and a deliberate visual voice. | ADOPT distinct visual hierarchy. REJECT generic novelty or arbitrary palette replacement in existing products. Guide, not measured UX. | T1 ledger-like budget and forecast, T2 illustrated atlas landmarks, T3 decision desk. Compare structural silhouettes, not just colours. |
| UI UX Pro Max (https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/scripts/design_system.py): category lookup -> multi-domain search -> reasoning -> style selection; unmatched categories fall back to a generic pattern. | ADOPT context selection and explicit fallback. REJECT automatically generated second master or generic fallback replacing approved design. Database ranking is a heuristic, not evidence of fitness. | Keep separate responsive composition, role-specific density, existing palette and DESIGN authority. |
| Hallmark (https://github.com/Nutlope/hallmark/blob/main/skills/hallmark/SKILL.md): study extracts macrostructure/type/colour, redesign preserves boundaries; critique distinguishes hierarchy, specificity, restraint and structural variety. | ADOPT structural critique and in-place refinement. REJECT wholesale theme rotation, new visual authority, invented content or auto-install. Official guide; no actual usability study. | T1 2-column decision/ledger, T2 map + field guide, T3 decision queue/detail + status ledger. Explicit synthetic amounts and no live state. |
| Vercel web-design-guidelines (https://github.com/vercel-labs/agent-skills/blob/main/skills/web-design-guidelines/SKILL.md): targeted code review of UI against external guidelines; full command reference fetch was unavailable in this review. | ADOPT targeted review only; do not substitute a lint audit for design. REJECT mutable remote instructions as automatic authority. | Native controls, focus, keyboard, meaningful labels, reduced motion, visible disabled reason. |
| Emil design engineering (https://github.com/emilkowalski/skills/blob/main/skills/emil-design-eng/SKILL.md): interruptible transitions for repeatable UI states; decorative effects should not obscure functional data. | ADOPT brief selection/press feedback, respect reduced motion. REJECT animated money totals, decorative bouncing, delay before action. | T2 map marker selection transitions and button press, T1/T3 instantaneous data/decision content. No dependencies. |

Before/after task quality uses the existing eight dimensions, with separate observations for visual appearance, reading order, task effort, state truth, keyboard/touch, identity and recovery. The above is primary-source structural analysis and design reasoning, not evidence of external app usability. Existing Korean SEED/education guidance and matching early-learning references remain relevant. No third-party code or skill installed.


## STEP 04/06 visual quality findings — same original samples, 2026-11-30
The implemented refinements follow the preceding DESIGN.md region maps. Actual screenshots and interaction evidence: design-quality-refinement/final-design-evidence.json and final-design-preview.jpg. This is a bounded sample comparison, not the independent final verdict.

| Dimension | Candidate comparison and tradeoff |
|---|---|
| Aesthetics | Three visibly distinct compositions: ledger, illustrated map, decision desk. Original palette retained. T2 artwork is simplified original vector art, not the approved product world; qualitative user preference NOT MEASURED. |
| Visibility | T1 forecast and pending review now in first phone viewport; T2 primary action bottom 635/844, 461/768, 495/820; T3 mobile next-action cell moved beside pinned work name. IMPROVED for these observed regions. |
| Legibility | T1 secondary forecast has a 24px number, explanatory text 14px; T2 native selected targets about 61px high and landmark labels supplemented by readable controls. Small map labels and font fallback remain limitations. |
| Usability | Quick entry -200,000 and reviewed -12,000 update conditional forecast from 128,590 to -71,410 to -83,410, without claiming cash balance. Map selection/preview/return and decision switching/return verified. Actual product task completion NOT MEASURED. |
| Convenience | Desktop T1 content height 1099 -> 900 at 1280×900, T3 initial first item detail preopened without focus jump; mobile T1 content grows from 1099 to 1150 because of new forecast; the main action stays visible. Do not conceal that tradeoff. |
| Consistency | Existing palette, original category figures, three zones and one locked zone, progress 7/12, and status ladder retained. New conditional forecast remains separate from recorded budget. |
| Stability | Seven final viewport sessions have no page errors or document horizontal overflow; simulated flows only, no actual backend/persistence or device proof. |
| Evolvability | Existing three HTML files and corresponding DESIGN.md refined, not new engines; common skill requires region-linked design before implementation. Cross-product operational adoption still not established. |

Independent approval is HOLD until appropriate reviewer and actual product authority evidence. No main merge, deployment or real product modifications in this refinement.


## Independent critique correction D1–D8, 2026-11-30
Read-only Claude independent critique REQ-20261130-143250-29d3, completed 14:36 KST, judged HOLD. Corrected D1 lighthouse unavailable semantics, D2 small phone map labels hidden in favour of legible native controls, D4 decision statuses aligned across queue/detail, D5 explicit decision status adjacent to sticky work identity, D6 desktop back control hidden, D7 desktop main action moved next to left decision column (x144,y585 rather than x430,y840), D8 pending copy clarified and mobile bottom clearance. D3 remaining blank tablet height is a conscious tradeoff to preserve original map aspect and avoid fabricated activity; not falsely claimed resolved. Follow-up 7 viewport actual browser replay: no page errors or document horizontal overflow, T2 preview/return and T3 selection/return passed, conditional budget number unchanged. Evidence in same existing design-quality-refinement/final-design-evidence.json. No real product approval, no product repository modification or deployment. Claude has not yet independently re-reviewed these fixes; HOLD remains.
