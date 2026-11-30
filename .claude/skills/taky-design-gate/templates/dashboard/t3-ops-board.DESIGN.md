---
version: alpha
name: t3-ops-board dashboard template
taky:
  mode: EXPLORE
  design_system_id: TAKY_DASH_TEMPLATE_T3_OPS_BOARD
  version: 0.1.0
  source_commit: candidate
  thresholds:
    min_font_px: 13
    premium:
      chars: 600   # ops board is a dense table by design (T3)
colors:
  bg: "#f6f7f8"
  surface: "#ffffff"
  line: "#dde1e4"
  none: "#8a9298"
  ink: "#16191c"
  sub: "#596168"
  accent: "#2f5bd3"
  done: "#1f7a4d"
  open: "#9a5b00"
typography:
  body:
    fontFamily: Noto Sans KR
    fontSize: 15px
dashboard:
  template: T3_OPS_BOARD
  question: "Taky가 지금 결정할 것은? 결정 대기 → 앱별 상태 사다리 한 줄."
  decision_metric: see Layout
  max_focal_points: 2
  max_kpis_first_viewport: 3
  max_filled_cta: 1
---

## Layout

Taky가 지금 결정할 것은? 결정 대기 → 앱별 상태 사다리 한 줄. Summary before detail. One accent use per screen.

## Do's and Don'ts

- Don't show a false zero; explain missing data.
- Never use colors outside the palette, gradients, text shadows or card grids for progress.

## User task and outcome (PILOT_FIXTURE_ONLY)

- Actor: operator/decision maker. Entry: decision queue. Question: what can I resolve now? Primary task: distinguish decisions requiring me from actions the executor can continue, then inspect one item and its evidence.
- Preserve: decision-first hierarchy, dense table, work identity, implementation / verification / real-device / release separation. Source state must be re-read; old example IDs and dates are illustrative only.
- Composition: current scope and source timestamp, highest-priority actionable queue, compact per-app state ladder, detail/exception on demand. Desktop uses dense columns; narrow screens use a labelled scrollable table or stacked detail without hiding key decision status. No generic card grid, no false completed badges.

| State | Visible design and copy | Primary behavior / success condition |
|---|---|---|
| first use / no queue | Distinguish no data from confirmed no pending decision | Offer refresh/source inspection; do not invent success. |
| normal | Separate operator decision, running, blocked, and next action | Inspect selected item, evidence, owner and affected revision. |
| waiting | Last confirmed state, elapsed time and running scope | No duplicate dispatch; other independent work can continue. |
| stale / partial | Explicit stale timestamp and missing receipt | Inspect evidence, refresh; no blanket green status. |
| decision | Explain target, expected effect, permission and reversibility | Review before authorized consequential operation; no unapproved merge/deploy. |
| success / failure | Persist actual request/ACK/result as separate states, give actionable recovery | A request is not execution, execution is not release; retry only idempotently or after checking prior state. |
| re-entry / connection failure | Last known snapshot and re-connection boundary | Preserve pending decisions and avoid duplicate execution. |

Evidence: sample state data must be labelled, inspect queue detail and return. For actual ORBIT, evidence binds work ID/revision and real request/response; no live commands or operational claims in the template. Compare information hierarchy, time to locate decision, state truth and recovery; preserve existing project separation.

## Independent D4–D6 correction contract, 2026-11-30
The list and detail must show the same single decision status per example (A "검토 대기", B "실기기 미확인", C "근거 확인 필요"); table stage values remain separate evidence stages, not competing decision statuses. Heading is "검토·확인이 필요한 예시 3건", not 3 approval requests. Mobile table pins the item name plus a short overall decision status and then offers horizontal scroll for stage columns. Desktop return button hidden, Escape and selecting another item remain available. No real approvals implied.

## STEP 03 refinement — decision desk, not status decoration
- Purpose: locate next decision and know why it requires attention, without confusing implementation, execution, device confirmation or publication. Preserve three example items and status ladder, evidence/permission boundaries, no real command or data.
- Header: current scope and explicit synthetic source, one decision count. Queue shows title and separate status, no numbered redundancy; active item uses blue left marker. Detail shows state, next check, source and authority in plain text. At 390px stack in reading order, 44px minimum controls; table offers horizontal scroll and pinned work identity. Next action moves adjacent to work name so the two most useful fields are readable before the ladder.
- At 900px+ queue is left column and detail right column within same decision desk; default desktop detail shows the first actual example decision without a focus jump; mobile starts collapsed to keep the table accessible. This is an explicit sample selection, not a new approval or completed status. Compact table remains below, with all status stages, 12px cell padding and existing palette. Detail return focuses prior item. Responsive composition is structural, not merely a wider card.
- States: no selected item = explicit guidance; selected item = exact evidence and next check; return/Esc = list. Actual stale/wait/authorization/failure remain product-owned states, not fake server operations in the sample. Color never substitutes for words. No automatically dispatching or approval action.
- Implementation map: .decision-desk/#decisionIdle/#decisionDetail, .queue-list, [data-decision], status table column order; compare phone and desktop first viewport, locate next action, inspect/return and stable states.
