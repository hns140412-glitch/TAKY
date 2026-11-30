// ORBIT mobile poller (2026-11-15, Claude). Base PC only. Every 10s: read the owner-only Drive inbox (phone questions),
// answer with the LOCAL dashboard (127.0.0.1:8766 /api/orbit/ask, or Claude relay when the phone asked "deep"),
// write a sanitized answer (no paths/excerpts) into the owner-only Drive outbox. Reuses the local clasp OAuth like
// TAKY_USAGE_MOBILE_UPLOAD.mjs. The dashboard is never exposed. Never logs credentials or question text.
// Usage: node TAKY_ORBIT_MOBILE_POLLER.mjs [--once] [--minutes N] [--interval 10]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {createRequire} from 'node:module';
import {pickQuestions, sanitizeRuleCard, sanitizeRelay, mergeOutbox, INBOX_SCHEMA, OUTBOX_SCHEMA,
        pickCommands, mergeResults, ACTIONS, commandLedgerStart, commandLedgerResult,
        commandLedgerRecover, commandLedgerExcluded, commandLedgerPublished} from './TAKY_ORBIT_MOBILE_CORE.mjs';

const BASE = 'http://127.0.0.1:8766';
const work = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'TAKY', 'USAGE_BOARD');
const stateFile = path.join(work, 'orbit_mailbox_state.json');
const logFile = path.join(work, 'orbit_mailbox_log.jsonl');
const args = process.argv.slice(2);
const once = args.includes('--once');
const minutes = Number(args[args.indexOf('--minutes') + 1]) || 0;
const interval = Math.max(5, Number(args[args.indexOf('--interval') + 1]) || 10) * 1000;

function log(o) { try { fs.appendFileSync(logFile, JSON.stringify({at: new Date().toISOString(), ...o}) + '\n'); } catch {} }
function loadState() {
  // Missing is a clean first launch. Corrupt existing state is NOT a clean launch:
  // recreating the mailbox or forgetting processed commands risks duplicates.
  if (!fs.existsSync(stateFile)) return {};
  const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  if (!state || typeof state !== 'object' || Array.isArray(state) ||
      (state.processed && (typeof state.processed !== 'object' || Array.isArray(state.processed)))) {
    throw new Error('ORBIT_MAILBOX_STATE_CORRUPT');
  }
  return state;
}
function saveState(s) { fs.mkdirSync(work, {recursive: true}); const t = stateFile + '.tmp'; fs.writeFileSync(t, JSON.stringify(s, null, 2) + '\n', {encoding: 'utf8', mode: 0o600}); fs.renameSync(t, stateFile); }

const claspDir = path.join(process.env.APPDATA, 'npm', 'node_modules', '@google', 'clasp');
const require = createRequire(path.join(claspDir, 'package.json'));
const {google} = require('googleapis');
const stored = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.clasprc.json'), 'utf8'));
const credentials = stored.tokens?.default || (stored.refresh_token ? stored : null);
if (!credentials || !credentials.refresh_token) throw new Error('GOOGLE_OAUTH_NOT_AUTHORIZED');
const client = new google.auth.OAuth2(credentials.client_id, credentials.client_secret);
client.setCredentials(credentials);
const drive = google.drive({version: 'v3', auth: client});

async function readJson(id) {
  const r = await drive.files.get({fileId: id, alt: 'media', supportsAllDrives: true}, {responseType: 'text'});
  return JSON.parse(typeof r.data === 'string' ? r.data : JSON.stringify(r.data));
}
async function writeJson(id, obj) {
  await drive.files.update({fileId: id, media: {mimeType: 'application/json', body: Readable.from([JSON.stringify(obj)])}, fields: 'id', supportsAllDrives: true});
}
async function ensureFiles(state) {
  for (const [key, name, init] of [['inboxId', 'TAKY_ORBIT_INBOX.json', {schema: INBOX_SCHEMA, questions: []}],
                                   ['outboxId', 'TAKY_ORBIT_OUTBOX.json', {schema: OUTBOX_SCHEMA, pollerAt: null, answers: []}]]) {
    if (state[key]) continue;
    const r = await drive.files.create({requestBody: {name, mimeType: 'application/json', description: 'TAKY ORBIT mobile mailbox (owner-only)'},
                                        media: {mimeType: 'application/json', body: Readable.from([JSON.stringify(init)])}, fields: 'id', supportsAllDrives: true});
    state[key] = r.data.id;
    log({event: 'CREATED', file: name});
  }
  state.processed ||= {};
  saveState(state);
  return state;
}

async function askLocal(q) {
  const r = await fetch(BASE + '/api/orbit/ask?q=' + encodeURIComponent(q), {signal: AbortSignal.timeout(60000)});
  if (!r.ok) throw new Error('ASK_HTTP_' + r.status);
  return r.json();
}
async function relayLocal(q) {
  const r = await fetch(BASE + '/api/orbit/relay', {method: 'POST', signal: AbortSignal.timeout(60000),
    headers: {'Content-Type': 'application/json', 'Origin': BASE, 'X-AG-Orbit': '1'}, body: JSON.stringify({q})});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('RELAY_' + (j.error?.code || r.status));
  const t0 = Date.now();
  while (Date.now() - t0 < 330000) {
    await new Promise(res => setTimeout(res, 2000));
    const s = await (await fetch(BASE + '/api/orbit/relay/' + j.id, {signal: AbortSignal.timeout(20000)})).json();
    if (s.state === 'DONE') return s;
    if (s.state === 'FAILED' || s.state === 'TIMEOUT') throw new Error('RELAY_' + s.state);
  }
  throw new Error('RELAY_WAIT_TIMEOUT');
}

// ---- Mobile commands (2026-11-15): same protected endpoints the dashboard buttons use (127.0.0.1 only).
async function post(p, body, headers, timeoutMs = 60000) {
  const r = await fetch(BASE + p, {method: 'POST', signal: AbortSignal.timeout(timeoutMs),
    headers: {'Content-Type': 'application/json', 'Origin': BASE, ...headers}, body: JSON.stringify(body || {})});
  const j = await r.json().catch(() => ({}));
  return {status: r.status, j};
}
async function runCommand(c) {
  if (c.action === 'recheck') {
    const sys = await (await fetch(BASE + '/api/system', {signal: AbortSignal.timeout(60000)})).json();
    const {status, j} = await post('/api/system/action', {action: 'recheck', reason: '휴대폰 ORBIT 명령'}, {'X-AG-Action': '1', 'X-AG-Token': sys.token || ''});
    return status === 200 ? {state: 'DONE', summary: '상황판 다시 점검 완료'} : {state: 'FAILED', summary: '점검 실패: ' + (j.error?.code || status)};
  }
  if (c.action === 'brain_run') {
    const {status, j} = await post('/api/brain/run', {stage: 'all'}, {'X-AG-Brain': '1'});
    return status === 202 ? {state: 'DONE', summary: 'ORBIT 전체 실행 시작: ' + (j.engines || []).join('→')}
      : {state: status === 409 ? 'REJECTED' : 'FAILED', summary: (status === 409 ? '이미 실행 중' : '실행 실패: ' + (j.error?.code || status))};
  }
  if (c.action === 'knowledge_refresh') {
    const {status, j} = await post('/api/knowledge/refresh', {}, {'X-AG-Knowledge': '1'}, 240000);
    return status === 200 ? {state: 'DONE', summary: '원문 색인 갱신: 문서 ' + (j.documents ?? '?') + ' · 갱신 ' + (j.updated ?? '?')}
      : {state: status === 409 ? 'REJECTED' : 'FAILED', summary: status === 409 ? '이미 색인 갱신 중' : '갱신 실패: ' + (j.error?.code || status)};
  }
  if (c.action === 'dispatch') {
    const {status, j} = await post('/api/dispatch', c.params, {'X-AG-Dispatch': '1'});
    if (status === 201) return {state: 'DONE', summary: c.params.to_role + '에게 보냄 ' + (j.id || '')};
    if (status === 200 && j.duplicate) return {state: 'DONE', summary: '24시간 안에 같은 요청이 있어 새로 만들지 않음 ' + (j.id || '')};
    if (status === 409) return {state: 'REJECTED', summary: '지금 관제 검사에 해당 예외가 없어 보내지 않음'};
    return {state: 'FAILED', summary: '보내기 실패: ' + (j.error?.code || status)};
  }
  if (c.action === 'decide') {   // 2026-11-19 판단 카드: 대시보드가 지금 판단 대기인지 다시 확인한 뒤 진행 기록에 전달
    const sys = await (await fetch(BASE + '/api/system', {signal: AbortSignal.timeout(60000)})).json();
    const {status, j} = await post('/api/system/action', {action: 'decide_work', work_id: c.params.work_id, verdict: c.params.verdict,
      reason: c.params.note, by: 'USER@휴대폰'}, {'X-AG-Action': '1', 'X-AG-Token': sys.token || ''});
    const ko = {APPROVE: '승인', HOLD: '보류', REJECT: '반려'}[c.params.verdict];
    if (status === 200) return {state: 'DONE', summary: c.params.work_id + ' ' + ko + ' 기록 — 진행 기록에 전달함'};
    if (status === 409) return {state: 'REJECTED', summary: '지금은 사용자 판단 대기가 아님(이미 결정됐거나 다른 담당 대기)'};
    return {state: 'FAILED', summary: '결정 기록 실패: ' + (j.error?.message || j.error?.code || status)};
  }
  return {state: 'REJECTED', summary: '휴대폰에서 허용되지 않은 동작'};
}

async function tick(state, lastBeat) {
  const inbox = await readJson(state.inboxId);
  const {todo, expired} = pickQuestions(inbox, state.processed);
  const answers = [];
  for (const q of expired) { state.processed[q.id] = Date.now(); answers.push({id: q.id, at: new Date().toISOString(), state: 'EXPIRED', lines: ['10분이 지나 처리하지 않았어요. 다시 물어 주세요.']}); }
  for (const q of todo) {
    const t0 = Date.now();
    let a;
    try {
      const card = await askLocal(q.q);
      a = sanitizeRuleCard(card);
      if (q.deep) {
        try { a = sanitizeRelay(await relayLocal(q.q)); }
        catch (e) { a.lines.push('Claude 중계 실패: ' + String(e.message).slice(0, 40) + ' — 규칙 답만 보여 드려요'); }
      }
      a.state = 'DONE';
    } catch (e) {
      a = {state: 'FAILED', lines: ['PC ORBIT이 답하지 못했어요: ' + String(e.message).slice(0, 40)]};
    }
    answers.push({id: q.id, at: new Date().toISOString(), ...a, totalSeconds: Math.round((Date.now() - t0) / 100) / 10});
    state.processed[q.id] = Date.now();
    log({event: 'ANSWERED', id: q.id, state: a.state, source: a.source, s: answers.at(-1).totalSeconds});
  }
  // A persisted command may have crashed AFTER its effect but BEFORE its
  // result. Never blindly execute it again; report uncertain outcome instead.
  const recovered = commandLedgerRecover(state);
  if (recovered.changed) saveState(state);
  const results = [...recovered.pending];
  const cmds = pickCommands(inbox, commandLedgerExcluded(state));
  for (const c of cmds.expired) { state.processed[c.id] = Date.now(); results.push({id: c.id, at: new Date().toISOString(), action: String(c.action || ''), state: 'EXPIRED', summary: '10분이 지나 실행하지 않음'}); }
  for (const c of cmds.refused) { state.processed[c.id] = Date.now(); results.push({id: c.id, at: new Date().toISOString(), action: c.action, state: 'REJECTED', summary: '휴대폰에서 허용되지 않음(' + c.reason + ')'}); log({event: 'CMD_REFUSED', id: c.id, reason: c.reason}); }
  for (const c of cmds.todo) {
    commandLedgerStart(state, c);
    saveState(state);                         // durable BEFORE any side effect
    let r;
    try { r = await runCommand(c); } catch (e) { r = {state: 'FAILED', summary: '실행 오류: ' + String(e.message).slice(0, 40)}; }
    const result = {id: c.id, at: new Date().toISOString(), action: c.action, risk: ACTIONS[c.action].risk, ...r};
    commandLedgerResult(state, result);
    saveState(state);                         // persist outcome BEFORE Drive send
    results.push(result);
    log({event: 'CMD', id: c.id, action: c.action, state: r.state});
  }
  for (const [id, at] of Object.entries(state.processed)) if (Date.now() - at > 86400000) delete state.processed[id];
  const beat = Date.now() - lastBeat > 60000;
  if (answers.length || results.length || beat) {
    // A read error is NOT an empty outbox: that would erase earlier receipts.
    const outbox = await readJson(state.outboxId);
    await writeJson(state.outboxId, mergeResults(mergeOutbox(outbox, answers, new Date().toISOString()), results, new Date().toISOString()));
    const delivered = results.filter(r => Object.hasOwn(state.commandJournal || {}, r.id)).map(r => r.id);
    if (delivered.length) commandLedgerPublished(state, delivered);
    saveState(state);
    return Date.now();
  }
  return lastBeat;
}

const state = await ensureFiles(loadState());
const deadline = minutes ? Date.now() + minutes * 60000 : 0;
let lastBeat = 0, errors = 0;
log({event: 'START', once, minutes});
while (true) {
  try { lastBeat = await tick(state, lastBeat); errors = 0; }
  catch (e) { errors++; log({event: 'ERROR', error: String(e.message).slice(0, 80)}); }
  if (once || (deadline && Date.now() > deadline)) break;
  await new Promise(res => setTimeout(res, errors ? Math.min(60000, interval * 2 ** errors) : interval));
}
if (errors) process.exitCode = 2;  // one-shot/scheduled callers must see HOLD
process.stdout.write(JSON.stringify({status: errors ? 'ORBIT_MOBILE_POLLER_HOLD' : 'ORBIT_MOBILE_POLLER_EXIT', inbox: !!state.inboxId, outbox: !!state.outboxId}) + '\n');
