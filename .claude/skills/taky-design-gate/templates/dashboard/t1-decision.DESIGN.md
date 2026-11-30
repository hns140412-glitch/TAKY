---
version: alpha
name: t1-decision dashboard template
taky:
  mode: EXPLORE
  design_system_id: TAKY_DASH_TEMPLATE_T1_DECISION
  version: 0.1.0
  source_commit: candidate
  thresholds:
    min_font_px: 13
colors:
  bg: "#f9fbfa"
  surface: "#ffffff"
  line: "#e6ecea"
  text: "#14201f"
  sub: "#5f6e72"
  teal: "#0f6e6a"
  teal_soft: "#dcefeb"
  ok: "#1d8f55"
  warn: "#a85d12"
  over: "#b3261e"
typography:
  body:
    fontFamily: Noto Sans KR
    fontSize: 15px
dashboard:
  template: T1_DECISION
  question: "이번 달 계획 안에 있나? 답 문장 → 남은 돈 → 범주별 남은 예산 → 예외 → 기록 1개."
  decision_metric: see Layout
  max_focal_points: 2
  max_kpis_first_viewport: 3
  max_filled_cta: 1
---

## Layout

이번 달 계획 안에 있나? 답 문장 → 남은 돈 → 범주별 남은 예산 → 예외 → 기록 1개. Summary before detail. One accent use per screen.

## Do's and Don'ts

- Don't show a false zero; explain missing data.
- Never use colors outside the palette, gradients, text shadows or card grids for progress.

## User task and outcome (PILOT_FIXTURE_ONLY)

- Actor: household budget manager. Entry: monthly budget home. Question: can I spend safely and what needs attention? Primary task: identify remaining spendable budget and resolve one uncertain expense or record an expense.
- Preserve: T1 decision-first layout, amount/pace distinction, real category semantics, approved product theme and existing flows. Template palette is not the SAVEY approved palette.
- Composition: date and status sentence first, one strongest decision amount, pace explanation, ranked category exceptions, then one context-appropriate action. Group evidence below the decision. No decorative KPI wall.
- Before a commit: distinguish recorded amount, pending review, upcoming commitment, and available amount; do not silently combine forecasts with actual transactions. Low-risk reversible navigation should not require confirmation. Only an impactful correction or uncertain transaction needs preview and explicit action.

| State | Visible design and copy | Primary behavior / success condition |
|---|---|---|
| first use / empty | No records yet; distinguish no budget from zero expenses. Explain what will appear. | Link to budget setup or record; never invent 0 available. |
| normal | Remaining amount, date range, usage pace, reason for exception | Select category or review pending record without losing period. |
| waiting | Keep known snapshot labelled as last updated; local loading indicator | Prevent duplicate submit; continue reading known data. |
| invalid / uncertain | Inline reason and original values, distinguish ambiguous from incorrect | Edit relevant field or review, preserve original entry; no silent record. |
| decision | Before/after amount and date/category on risky correction | Confirm/cancel; clear affected record, unchanged data and resulting period. |
| success | Actual saved/kept status and updated relevant values | Reopen/reload proves saved record when using real store; fixture only displays simulated outcome. |
| re-entry / stale / offline | Last known date, unsynced vs synced distinction | Retry or continue with explicit offline boundary; no fake save. |

Evidence: before/after same period, fixture identity, viewport, task state, and region. Compare reading order, legibility, user steps, correct record status, and recovery. Real household values or real financial results are not part of this template. A simulated record must be visibly labelled; no real storage or financial connection in the sample.

## Review correction
Keep quick entry as the main action and put review under pending items. The sample excludes pending records from the displayed available budget, labels that explicitly, and updates recorded totals after either sample action. Only the first pending fixture is reviewable; no real records are saved.

## Independent D7–D8 correction contract, 2026-11-30
At >=900px main quick-entry button sits next to the decision column rather than pinned to the window bottom; on phone keep reachable fixed action and provide enough document end padding that last category and note can scroll above it. The pending line says "확인 전 2건(1건 금액 미정)은 빼고 계산" and after one reviewed entry "확인 전 1건(금액 미정)은 빼고 계산". All figures remain synthetic, with no implied actual balance.

## STEP 03 refinement — decision ledger, not a generic dashboard
- Purpose: answer whether this month's budget can absorb the next expense. Existing 755,000원 is recorded-budget remainder before upcoming commitments and uncertain entries. Show upcoming 626,410원 separately; forecast 128,590원 is conditional, not bank cash or a safe-to-spend promise. Recalculate from the existing sample remainder after either record path. Preserve five category totals, month pace, uncertain review, quick entry, error/preview/commit/reset.
- Reading order: header > recorded remainder > monthly pace > conditional upcoming forecast > immediate exception > category ledger. Pending record review remains discoverable before categories; no second filled CTA. Quick entry remains main action, uncertainty requires explicit review.
- 390×844: 16px gutters, 16px gap, decision number 36px, secondary forecast 24px, 14px explanatory copy; quick-entry action at bottom, with safe-area padding. 1024+ desktop: two columns, left decision/exceptions and right category ledger; 24px gutter, max 1040px, same DOM reading order. Form and results full width; no duplicated amounts or controls. Use existing teal/ink/surface/warning palette, no new tokens. Do not move quick action away from the user.
- States: normal/negative forecast uses signed number and explicit caution; pending amount unknown is not zero. Invalid entry preserves form; review preview keeps prior/proposed values; simulated success updates category and forecast immediately. No actual storage or live banking. Waiting/offline/empty belong to product, not invented sample results.
- Implementation map: header/hero (#remaining, #paceChart, #forecastAmount), #exceptionSection/#categorySection, #mainCta, commit(). Evaluate the initial budget interpretation and quick-record/review outcome, not pixel similarity to an unapproved earlier candidate.
