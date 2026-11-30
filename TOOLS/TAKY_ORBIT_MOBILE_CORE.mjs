// ORBIT mobile mailbox core (2026-11-15, Claude): pure functions shared by the poller and its test.
// Answers leaving the PC carry a summary only: no source paths, no raw excerpts, no evidence paths, bounded size.
export const Q_RE = /^MQ-\d{8}-\d{6}-[0-9a-f]{4}$/;
export const INBOX_SCHEMA = 'TAKY_ORBIT_INBOX_V1';
export const OUTBOX_SCHEMA = 'TAKY_ORBIT_OUTBOX_V1';
export const MAX_LINES = 8, MAX_LINE = 140, MAX_ANSWERS = 20, MAX_OUTBOX_BYTES = 40000;

const PATHISH = [
  /\((?:[^()]*?[\\/][^()]*?)\)/g,                       // (WORKBENCH/x.md L19), (C:\a\b)
  /`[^`]*[\\/][^`]*`/g,                                 // `path/with/slash`
  /[A-Za-z]:\\[^\s,)]+/g,                               // C:\abs\path
  /(?:^|\s)[#\w.\-가-힣]+(?:\/[#\w.\-가-힣·]+)+\.[A-Za-z0-9]{1,5}\b/g,   // rel/path/file.ext
  /\bL\d+(?:[–-]L?\d+)?\b/g,                            // line refs left after path removal
];

export function stripPaths(s) {
  let t = String(s ?? '');
  for (const re of PATHISH) t = t.replace(re, ' ');
  return t.replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').trim();
}

export function cut(s, n) {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length <= n ? s : s.slice(0, n - 1) + '…';
}

/** Local Orbit card (rule answer) -> mobile-safe answer. */
export function sanitizeRuleCard(card) {
  const lines = [];
  for (const raw of card?.lines || []) {
    const l = String(raw);
    if (/^(원문|조각)\s/.test(l)) continue;                          // raw document excerpts stay on the PC
    const cand = l.match(/^승격 후보 (FM-[0-9a-f]{10}) \[(\w+)\]/);
    if (cand) { lines.push(`승격 후보 ${cand[1]} [${cand[2]}] — 내용은 PC 대시보드에서`); continue; }
    const s = stripPaths(l);
    if (s) lines.push(cut(s, MAX_LINE));
    if (lines.length >= MAX_LINES) break;
  }
  const hidden = (card?.lines || []).filter(l => /^(원문|조각)\s/.test(String(l))).length;
  if (hidden && lines.length < MAX_LINES) lines.push(`원문 근거 ${hidden}건은 PC 대시보드에서 볼 수 있어요`);
  return {source: 'rule', intent: card?.intent || null, topic: card?.topic || null, title: cut(stripPaths(card?.title), 60),
          lines, evidenceCount: (card?.evidence || []).length};
}

/** Claude relay card -> mobile-safe answer. */
export function sanitizeRelay(res) {
  const lines = (res?.lines || []).map(l => cut(stripPaths(String(l).replace(/\*\*/g, '')), MAX_LINE)).filter(Boolean).slice(0, MAX_LINES);
  return {source: 'claude', intent: 'CLAUDE', title: 'Claude 답 · ' + (res?.model || ''), lines,
          evidenceCount: (res?.evidence || []).length, seconds: res?.seconds ?? null};
}

/** Questions to process now: valid id, not expired, not already processed. */
export function pickQuestions(inbox, processed, now = Date.now()) {
  if (!inbox || inbox.schema !== INBOX_SCHEMA || !Array.isArray(inbox.questions)) return {todo: [], expired: []};
  const todo = [], expired = [];
  for (const q of inbox.questions) {
    if (!q || !Q_RE.test(q.id || '') || processed[q.id]) continue;
    const text = cut(q.q, 200);
    if (!text) continue;
    if (!(Date.parse(q.expiresAt) > now)) { expired.push(q); continue; }
    todo.push({id: q.id, q: text, deep: q.deep === true});
  }
  return {todo, expired};
}

/** Merge new answers into the outbox, newest last, bounded by count and bytes. */
export function mergeOutbox(outbox, answers, nowIso) {
  const prev = outbox && outbox.schema === OUTBOX_SCHEMA && Array.isArray(outbox.answers) ? outbox.answers : [];
  const ids = new Set(answers.map(a => a.id));
  const results = outbox && Array.isArray(outbox.results) ? outbox.results : [];   // command results are kept (2026-11-15)
  let all = prev.filter(a => !ids.has(a.id)).concat(answers).slice(-MAX_ANSWERS);
  let box = {schema: OUTBOX_SCHEMA, pollerAt: nowIso, answers: all, results};
  while (Buffer.byteLength(JSON.stringify(box)) > MAX_OUTBOX_BYTES && all.length > 1) {
    all = all.slice(1);
    box = {schema: OUTBOX_SCHEMA, pollerAt: nowIso, answers: all, results};
  }
  return box;
}

// ---- Mobile commands (2026-11-15): L0 safe runs + L1 dispatch. L2+ (scheduled tasks etc.) are refused here.
export const C_RE = /^MC-\d{8}-\d{6}-[0-9a-f]{4}$/;
export const ROLES = ['USER', 'CHATGPT', 'CLAUDE', 'CODEX', 'COLLECTOR'];
export const ACTIONS = {
  recheck: {risk: 'L0', label: '상황판 다시 점검'},
  brain_run: {risk: 'L0', label: 'ORBIT 전체 실행'},
  knowledge_refresh: {risk: 'L0', label: '원문 색인 갱신'},
  dispatch: {risk: 'L1', label: '담당에게 보내기'},
  decide: {risk: 'L1', label: '판단 카드 결정 기록'},   // 2026-11-19: 진행 기록에 전달만(파일 변경·배포 없음)
};
const VERDICTS = ['APPROVE', 'HOLD', 'REJECT'];
const WORK_RE = /^AG[PW]-\d{8}-\d{4}$/, RULE_RE = /^[A-Z_]{2,32}$/;

/** Validate one command; returns {ok, action, params} or {ok:false, reason}. Unknown or L2+ actions are refused. */
export function validateCommand(c) {
  if (!c || !C_RE.test(c.id || '')) return {ok: false, reason: 'BAD_ID'};
  const spec = ACTIONS[c.action];
  if (!spec) return {ok: false, reason: 'NOT_ALLOWED_ON_MOBILE'};
  if (c.action === 'decide') {
    const d = c.params || {};
    const note = typeof d.note === 'string' ? d.note.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    if (!WORK_RE.test(d.work_id || '') || !VERDICTS.includes(d.verdict)) return {ok: false, reason: 'BAD_PARAMS'};
    if (d.verdict !== 'APPROVE' && note.length < 2) return {ok: false, reason: 'REASON_REQUIRED'};
    if (d.confirmed !== true) return {ok: false, reason: 'NOT_CONFIRMED'};
    return {ok: true, action: 'decide', params: {work_id: d.work_id, verdict: d.verdict, note}};
  }
  if (c.action !== 'dispatch') return {ok: true, action: c.action, params: {}};
  const p = c.params || {};
  const work = Array.isArray(p.work_ids) ? p.work_ids : [];
  const rules = Array.isArray(p.rules) ? p.rules : [];
  if (!ROLES.includes(p.to_role) || work.length > 3 || !work.every(w => WORK_RE.test(w)) || rules.length < 1 || rules.length > 3 || !rules.every(r => RULE_RE.test(r)))
    return {ok: false, reason: 'BAD_PARAMS'};
  if (p.confirmed !== true) return {ok: false, reason: 'NOT_CONFIRMED'};
  return {ok: true, action: 'dispatch', params: {to_role: p.to_role, work_ids: work, rules}};
}

export function pickCommands(inbox, processed, now = Date.now()) {
  const todo = [], refused = [], expired = [];
  for (const c of (inbox && Array.isArray(inbox.commands) ? inbox.commands : [])) {
    if (!c || !C_RE.test(c.id || '') || processed[c.id]) continue;
    if (!(Date.parse(c.expiresAt) > now)) { expired.push(c); continue; }
    const v = validateCommand(c);
    if (v.ok) todo.push({id: c.id, action: v.action, params: v.params});
    else refused.push({id: c.id, action: String(c.action || '').slice(0, 24), reason: v.reason});
  }
  return {todo, refused, expired};
}

export function mergeResults(outbox, results, nowIso) {
  const base = outbox && outbox.schema === OUTBOX_SCHEMA ? outbox : {schema: OUTBOX_SCHEMA, answers: []};
  const prev = Array.isArray(base.results) ? base.results : [];
  const ids = new Set(results.map(r => r.id));
  return {...base, pollerAt: nowIso, results: prev.filter(r => !ids.has(r.id)).concat(results).slice(-MAX_ANSWERS)};
}


// Crash-safe command ledger for the existing ORBIT mobile mailbox.
// This is not an executor or a retry authority: a crashed side-effecting
// command has an UNKNOWN outcome until a trusted readback reconciles it.
// Reboot must neither silently lose it nor execute it a second time.
export function commandLedgerStart(state, command, at = new Date().toISOString()) {
  if (!state || !command || !C_RE.test(command.id || '') || !ACTIONS[command.action]) {
    throw new Error('COMMAND_LEDGER_INVALID_START');
  }
  state.processed ||= {};
  state.commandJournal ||= {};
  if (state.processed[command.id] || state.commandJournal[command.id]) {
    throw new Error('COMMAND_LEDGER_ALREADY_CLAIMED');
  }
  state.commandJournal[command.id] = {
    phase: 'IN_FLIGHT', action: command.action, startedAt: at
  };
}

export function commandLedgerResult(state, result) {
  const row = state?.commandJournal?.[result?.id];
  if (!row || row.phase !== 'IN_FLIGHT' || typeof result.state !== 'string' ||
      result.action !== row.action || typeof result.summary !== 'string') {
    throw new Error('COMMAND_LEDGER_BAD_RESULT');
  }
  row.phase = 'RESULT_READY';
  row.result = {...result};
}

export function commandLedgerRecover(state, at = new Date().toISOString()) {
  if (!state || Array.isArray(state.commandJournal) ||
      (state.commandJournal && typeof state.commandJournal !== 'object')) {
    throw new Error('COMMAND_LEDGER_CORRUPT');
  }
  state.commandJournal ||= {};
  const pending = [];
  let changed = false;
  for (const [id, row] of Object.entries(state.commandJournal)) {
    if (!C_RE.test(id) || !row || !ACTIONS[row.action]) throw new Error('COMMAND_LEDGER_CORRUPT');
    if (row.phase === 'IN_FLIGHT') {
      row.result = {
        id, action: row.action, risk: ACTIONS[row.action].risk, at,
        state: 'NEEDS_RECONCILIATION',
        summary: 'PC 중단으로 실행 여부를 확인해야 합니다. 자동 재실행하지 않았습니다.'
      };
      row.phase = 'RESULT_READY';
      changed = true;
    }
    if (row.phase !== 'RESULT_READY' || !row.result ||
        row.result.id !== id || row.result.action !== row.action) {
      throw new Error('COMMAND_LEDGER_CORRUPT');
    }
    pending.push({...row.result});
  }
  return {pending, changed};
}

export function commandLedgerExcluded(state) {
  return Object.assign({}, state?.processed || {},
    Object.fromEntries(Object.keys(state?.commandJournal || {}).map(id => [id, 1])));
}

export function commandLedgerPublished(state, ids, now = Date.now()) {
  if (!Number.isFinite(now)) throw new Error('COMMAND_LEDGER_INVALID_TIME');
  state.processed ||= {};
  state.commandJournal ||= {};
  for (const id of ids) {
    const row = state.commandJournal[id];
    if (!row || row.phase !== 'RESULT_READY') throw new Error('COMMAND_LEDGER_NOT_READY');
  }
  for (const id of ids) {
    state.processed[id] = now;
    delete state.commandJournal[id];
  }
}
