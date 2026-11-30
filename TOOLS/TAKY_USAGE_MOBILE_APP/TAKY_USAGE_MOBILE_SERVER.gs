// TAKY usage mobile viewer. Deploy only to "Only myself", executing as owner.
// The setup script binds one app-owned sanitized Drive file ID before publishing.
const TAKY_MOBILE_CLOUD_FILE_ID = '1nfyzMSmTqZiTUe5rneaBUDcFqlmhUkw9';
function doGet() {
  return HtmlService.createHtmlOutputFromFile('TAKY_USAGE_MOBILE_VIEW')
    .setTitle('TAKY AI 사용량')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function loadUsage() {
  const id = TAKY_MOBILE_CLOUD_FILE_ID;
  if (!id) return {ok:false, error:'DRIVE_FILE_NOT_CONFIGURED'};
  try {
    const text = DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8');
    if (text.length > 100000) throw new Error('SNAPSHOT_TOO_LARGE');
    const cached = JSON.parse(text);
    if (cached.schema !== 'TAKY_USAGE_MOBILE_PROJECTION_V1' || !Array.isArray(cached.providers))
      throw new Error('INVALID_PROJECTION_SCHEMA');
    const bridge = cached.bridge;
    delete cached.bridge; // Never disclose private access key to browser.
    delete cached.orbitMailbox; // Mailbox file IDs stay server-side.
    let data = cached;
    let source = 'CACHED_DRIVE';
    let pcReachable = false;
    let liveRefresh = false;
    if (bridge && /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(bridge.baseUrl) &&
        /^[a-f0-9]{64}$/.test(bridge.accessKey)) {
      try {
        const r = UrlFetchApp.fetch(bridge.baseUrl+'/api/usage/mobile', {
          method:'get', muteHttpExceptions:true, followRedirects:false,
          headers:{'X-TAKY-Usage-Key':bridge.accessKey}
        });
        if (r.getResponseCode() === 200) {
          const reply = JSON.parse(r.getContentText('UTF-8'));
          if (reply.ok && reply.data && reply.data.schema === 'TAKY_USAGE_MOBILE_PROJECTION_V1' &&
              Array.isArray(reply.data.providers)) {
            data = reply.data;
            delete data.bridge;
            delete data.orbitMailbox;
            pcReachable = true;
            liveRefresh = reply.refreshed === true;
            source = 'LIVE_PC';
          }
        }
      } catch(e) { /* Offline PC: return clearly labeled cached snapshot. */ }
    }
    const captured = Date.parse(data.exportedAt);
    const ageMs = Date.now() - captured;
    const freshSync = Number.isFinite(ageMs) && ageMs >= -120000 && ageMs < 12*60*1000;
    return {ok:true, data, synchronized:freshSync, ageMinutes:Math.round(ageMs/60000),
            source, pcReachable, liveRefresh};
  } catch(e) {
    return {ok:false, error:'SNAPSHOT_UNAVAILABLE'};
  }
}


// --- ORBIT mobile mailbox (2026-11-15). The phone never reaches the PC: questions go to an owner-only Drive
// inbox file, the base PC poller (existing clasp OAuth) answers into an owner-only outbox file.
// File IDs come from the usage projection (orbitMailbox) and never reach the browser.
const ORBIT_Q_RE = /^MQ-\d{8}-\d{6}-[0-9a-f]{4}$/;
function orbitMailbox_() {
  const cached = JSON.parse(DriveApp.getFileById(TAKY_MOBILE_CLOUD_FILE_ID).getBlob().getDataAsString('UTF-8'));
  const m = cached.orbitMailbox;
  if (!m || !/^[A-Za-z0-9_-]{20,}$/.test(m.inboxId || '') || !/^[A-Za-z0-9_-]{20,}$/.test(m.outboxId || ''))
    throw new Error('ORBIT_MAILBOX_NOT_CONFIGURED');
  return m;
}
function orbitAsk(question, deep) {
  const q = String(question || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!q) return {ok:false, error:'EMPTY_QUESTION'};
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const m = orbitMailbox_();
    const file = DriveApp.getFileById(m.inboxId);
    let box = {};
    try { box = JSON.parse(file.getBlob().getDataAsString('UTF-8')); } catch (e) { box = {}; }
    if (box.schema !== 'TAKY_ORBIT_INBOX_V1' || !Array.isArray(box.questions)) box = {schema:'TAKY_ORBIT_INBOX_V1', questions:[]};
    const now = Date.now();
    const hex = Utilities.getUuid().replace(/[^0-9a-f]/g, '').slice(0, 4);
    const id = 'MQ-' + Utilities.formatDate(new Date(now), 'Asia/Seoul', 'yyyyMMdd-HHmmss') + '-' + hex;
    box.questions = box.questions.filter(x => Date.parse(x.expiresAt) > now).slice(-19);
    box.questions.push({id, q, deep: deep === true, at: new Date(now).toISOString(), expiresAt: new Date(now + 10 * 60000).toISOString()});
    file.setContent(JSON.stringify(box));
    return {ok:true, id};
  } catch (e) {
    return {ok:false, error: String(e && e.message || e).slice(0, 60)};
  } finally {
    lock.releaseLock();
  }
}
function orbitAnswer(id) {
  if (!ORBIT_Q_RE.test(String(id || ''))) return {ok:false, error:'BAD_ID'};
  try {
    const m = orbitMailbox_();
    const box = JSON.parse(DriveApp.getFileById(m.outboxId).getBlob().getDataAsString('UTF-8'));
    if (box.schema !== 'TAKY_ORBIT_OUTBOX_V1') return {ok:false, error:'BAD_OUTBOX'};
    const a = (box.answers || []).find(x => x.id === id);
    return a ? {ok:true, answer:a} : {ok:true, waiting:true, pollerAt: box.pollerAt || null};
  } catch (e) {
    return {ok:false, error: String(e && e.message || e).slice(0, 60)};
  }
}

// --- ORBIT mobile commands (2026-11-15): L0 safe runs + L1 dispatch only. L2+ never accepted here
// (the base PC poller re-validates the same allowlist and runs through the dashboard's protected endpoints).
const ORBIT_C_RE = /^MC-\d{8}-\d{6}-[0-9a-f]{4}$/;
const ORBIT_ACTIONS = {recheck: 'L0', brain_run: 'L0', knowledge_refresh: 'L0', dispatch: 'L1', decide: 'L1'};   // decide: 2026-11-19 판단 카드
const ORBIT_ROLES = ['USER', 'CHATGPT', 'CLAUDE', 'CODEX', 'COLLECTOR'];
function orbitCommand(action, params) {
  if (!Object.prototype.hasOwnProperty.call(ORBIT_ACTIONS, action)) return {ok:false, error:'NOT_ALLOWED_ON_MOBILE'};
  let p = {};
  if (action === 'dispatch') {
    const x = params || {};
    const work = Array.isArray(x.work_ids) ? x.work_ids.slice(0, 3) : [];
    const rules = Array.isArray(x.rules) ? x.rules.slice(0, 3) : [];
    if (ORBIT_ROLES.indexOf(x.to_role) < 0 || !work.every(w => /^AG[PW]-\d{8}-\d{4}$/.test(w)) || !rules.length || !rules.every(r => /^[A-Z_]{2,32}$/.test(r)))
      return {ok:false, error:'BAD_PARAMS'};
    if (x.confirmed !== true) return {ok:false, error:'NOT_CONFIRMED'};
    p = {to_role: x.to_role, work_ids: work, rules, confirmed: true};
  }
  if (action === 'decide') {
    const x = params || {};
    const note = typeof x.note === 'string' ? x.note.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    if (!/^AG[PW]-\d{8}-\d{4}$/.test(x.work_id || '') || ['APPROVE', 'HOLD', 'REJECT'].indexOf(x.verdict) < 0) return {ok:false, error:'BAD_PARAMS'};
    if (x.verdict !== 'APPROVE' && note.length < 2) return {ok:false, error:'REASON_REQUIRED'};
    if (x.confirmed !== true) return {ok:false, error:'NOT_CONFIRMED'};
    p = {work_id: x.work_id, verdict: x.verdict, note, confirmed: true};
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const m = orbitMailbox_();
    const file = DriveApp.getFileById(m.inboxId);
    let box = {};
    try { box = JSON.parse(file.getBlob().getDataAsString('UTF-8')); } catch (e) { box = {}; }
    if (box.schema !== 'TAKY_ORBIT_INBOX_V1') box = {schema:'TAKY_ORBIT_INBOX_V1', questions:[]};
    const now = Date.now();
    const hex = Utilities.getUuid().replace(/[^0-9a-f]/g, '').slice(0, 4);
    const id = 'MC-' + Utilities.formatDate(new Date(now), 'Asia/Seoul', 'yyyyMMdd-HHmmss') + '-' + hex;
    box.commands = (Array.isArray(box.commands) ? box.commands : []).filter(x => Date.parse(x.expiresAt) > now).slice(-19);
    box.commands.push({id, action, params: p, at: new Date(now).toISOString(), expiresAt: new Date(now + 10 * 60000).toISOString()});
    file.setContent(JSON.stringify(box));
    return {ok:true, id, risk: ORBIT_ACTIONS[action]};
  } catch (e) {
    return {ok:false, error: String(e && e.message || e).slice(0, 60)};
  } finally {
    lock.releaseLock();
  }
}
function orbitCommandResult(id) {
  if (!ORBIT_C_RE.test(String(id || ''))) return {ok:false, error:'BAD_ID'};
  try {
    const m = orbitMailbox_();
    const box = JSON.parse(DriveApp.getFileById(m.outboxId).getBlob().getDataAsString('UTF-8'));
    const r = (box.results || []).find(x => x.id === id);
    return r ? {ok:true, result:r} : {ok:true, waiting:true, pollerAt: box.pollerAt || null};
  } catch (e) {
    return {ok:false, error: String(e && e.message || e).slice(0, 60)};
  }
}

// --- Remote authorization (2026-11-16): the owner can approve new scopes (e.g. Drive write for the mailbox) from the phone.
// Returns Google's own consent URL only when authorization is required; nothing is approved by the script itself.
function orbitAuth() {
  try {
    const info = ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL);
    const required = info.getAuthorizationStatus() === ScriptApp.AuthorizationStatus.REQUIRED;
    const url = required ? String(info.getAuthorizationUrl() || '') : '';
    return {ok:true, required, url: /^https:\/\/(accounts|script)\.google\.com\//.test(url) ? url : null};
  } catch (e) {
    return {ok:false, error: String(e && e.message || e).slice(0, 60)};
  }
}

