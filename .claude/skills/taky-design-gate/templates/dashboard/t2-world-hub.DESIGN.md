---
version: alpha
name: t2-world-hub dashboard template
taky:
  mode: EXPLORE
  design_system_id: TAKY_DASH_TEMPLATE_T2_WORLD_HUB
  version: 0.1.0
  source_commit: candidate
  thresholds:
    min_font_px: 13
colors:
  sky: "#e3f5fc"
  sea: "#1d87a8"
  sand: "#fff8ec"
  land: "#cfe8c4"
  ink: "#0f2e36"
  sub: "#4a6066"
  lit: "#e8743b"
  white: "#ffffff"
typography:
  body:
    fontFamily: Noto Sans KR
    fontSize: 15px
characters:
  per_screen:
    - screen: T2_SAMPLE_HUB_AND_PREVIEW
      max: 0
      roles: []
dashboard:
  template: T2_WORLD_HUB
  question: "오늘 어디로 갈까? 섬 지도 위 구역별 등불 → 탐험 시작 1개."
  decision_metric: see Layout
  max_focal_points: 2
  max_kpis_first_viewport: 3
  max_filled_cta: 1
---

## Layout

오늘 어디로 갈까? 섬 지도 위 구역별 등불 → 탐험 시작 1개. Summary before detail. One accent use per screen.

## Do's and Don'ts

- Don't show a false zero; explain missing data.
- Never use colors outside the palette, gradients, text shadows or card grids for progress.

## User task and outcome (PILOT_FIXTURE_ONLY)

- Actor: child learner; adult setup is a separate context. Entry: world map. Question: where do I go now? Primary task: select an available place, understand the next activity and enter the intended learning path. Completion for this template is selecting and previewing that place; actual lesson start, progress and achievement belong to the product and are deliberately not simulated. The sample assumes a beginning reader with touch/keyboard input, not a non-reader or voice-first child. Use native text controls at least 54px high; map pointer targets complement those controls. Real product age, voice, and touch requirements must be assessed separately.
- Preserve: WORLD FIRST, spatial landmarks, a clear main action, approved world illustration/characters and educational sequence, existing child/guardian boundaries. Never turn the hub into a generic admin dashboard or copy the template illustration into an approved app.
- Composition: child identity and meaningful progress in compact header, world map as dominant region, accessible labels with place and progress, next place guidance and one primary CTA. Use status/shape and plain language, not color alone. Character role and density follow DGC-34. Motion is optional, reduced-motion compatible, and never required to understand a task.

| State | Visible design and copy | Primary behavior / success condition |
|---|---|---|
| first visit | Show one suggested place and simple next action | Enter a place without explaining a complex menu; no invented achievement. |
| normal / selected | Map location highlighted, selected place name and concrete next-activity meaning | Tap/keyboard selection updates the same preview; primary CTA refers to selected place. |
| waiting | Keep chosen place visible, short loading message | Prevent repeated start while loading; allow return if supported. |
| locked / unavailable | Plain age-appropriate reason and available next option | No false unlock or misleading disabled CTA; parent action only where required. |
| error / disconnected | Keep selected place, simple retry or return | Do not mark progress as earned; no loss of selection. |
| success | Show actually recorded progress and next place | Actual product must prove learning outcome and persistence; sample may show only preview. |
| re-entry | Resume known prior activity with clear start/resume distinction | Never fabricate completed lesson or earned reward. |

Evidence: same viewport/age/input context and task state; demonstrate real selection, keyboard and touch targets, selected-place preview, return and retry. Existing product screen contract, learning outcome and parent authorization are separate from this illustrative sample. Real voice, scoring, saved progress and actual education content are not implemented by the template.

## Korean educational and interaction evidence (reference, not approval)

- Education Ministry final announcement (2022-12-22; OFFICIAL_GUIDE, public education source): https://www.korea.kr/briefing/policyBriefingView.do?newsId=156544066 . Observed: learner agency, foundational Hangul, inquiry/problem solving and individualized feedback. Interpretation: explain what a child can actually explore before the next action, preserve meaningful choice and distinguish a preview from learning achievement. This is a curriculum direction, not an evaluated app UX or proof of age-specific learning effectiveness.
- Karrot SEED Action Button (OFFICIAL_GUIDE, Korean component system): https://seed-design.io/components/action-button ; https://seed-design.io/react/components/action-button . Observed: separate enabled, pressed, loading and disabled states; loading does not automatically imply disabled in the React example. Interpretation: show availability/selection explicitly; for a genuine ongoing commit prevent duplicate submissions according to the task's semantics, not by confusing all loading with unavailable. Do not copy brand colors or install dependencies.
- Sample implementation: selected place now states a concrete illustrative activity; the preview heading says activity preview rather than arrival, and its copy explicitly says learning has not started and progress does not change. Keep existing direct entry and learning engine in a real product. These examples are not curriculum-mapped lessons. External age-matched application capture and learner outcomes remain unverified.

## Independent D1–D3 correction contract, 2026-11-30
The lighthouse is unavailable in map, native button, hint and action; use one child-readable phrase "아직 준비 중" and never "새 장소". On 390px the SVG 800-wide coordinate labels are too small: hide in-map text at <=600px, retain native place controls and a visible legend saying to use the buttons; on larger displays preserve map labels. Do not pretend a small SVG label is legible. Tablet map keeps its actual 800:520 aspect; remaining height is intentional rather than stretching map or inventing lessons. Preserve 7/12 and 3 available zones.

## STEP 03 refinement — illustrated field guide and accessible route
- Purpose: child understands where to explore and what the next activity is. Map is a spatial scene with recognizable landmarks, not coloured circles or four repeated cards. Preserve names, 7/12 synthetic progress, three available zones, lighthouse unavailable, actual map and native keyboard selection, preview/return, no fabricated learning.
- Visual vocabulary: existing sea/sand/land/ink/orange palette; woodland trees and sound waves for sound forest, letter stones for Hangul hill, folded paper for workshop, outlined lighthouse for unavailable. Illustration is original simplified SVG geometry for this sample, not an approved product asset. A strong outline and selected native control indicate choice without relying on orange alone. No character added (max 0 for this sample).
- Phone: 16px gutter, map uses available width and ratio 800:520, readable 54px native controls remain available below. Selected place and next activity grouped with one 64px primary action. Tablet landscape 1024×768 / 1180×820 and desktop: map left (about two-thirds), guide right (at least 300px), map dominates, no viewport-height dead space. Native labels are the accessible equivalent of the map pointer areas. Preview swaps within guide instead of pushing it below the viewport, return restores focus; no additional learning step is implied.
- Interaction: selected-place update immediate; 140ms stroke/outline transition and 100ms press feedback; reduced motion removes both. Available place preview remains optional guidance. In a real product direct lesson/resume is not replaced. Unavailable reason visible, progress unchanged. Non-reader/audio and actual learning state remain outside sample proof.
- Implementation map: .map-region/.guide, .zone art and hit targets, #places, #placeName/#placeHint/#go, #placePreview; select()/open/return; compare 390 and actual tablet sizes. Visual criterion: distinctive landmarks plus legible alternative, not an imitation of approved product artwork.
