// node TAKY_JARVIS_MOBILE_CORE.test.mjs — pure logic only (no Drive, no network).
import assert from 'node:assert/strict';
import {pickQuestions, sanitizeRuleCard, sanitizeRelay, mergeOutbox, stripPaths, INBOX_SCHEMA, OUTBOX_SCHEMA, MAX_LINES} from './TAKY_JARVIS_MOBILE_CORE.mjs';

const now = Date.parse('2026-11-15T07:30:00Z');
const inbox = {schema: INBOX_SCHEMA, questions: [
  {id: 'MQ-20261115-163000-abcd', q: '지금 막힌 거 뭐야?', at: '', expiresAt: '2026-11-15T07:35:00Z'},
  {id: 'MQ-20261115-162000-ffff', q: '오래된 질문', expiresAt: '2026-11-15T07:20:00Z'},
  {id: 'BAD', q: 'x', expiresAt: '2026-11-15T07:35:00Z'},
  {id: 'MQ-20261115-163001-aaaa', q: '이미 처리', expiresAt: '2026-11-15T07:35:00Z'},
  {id: 'MQ-20261115-163002-bbbb', q: 'Dropbox 규칙?', deep: true, expiresAt: '2026-11-15T07:35:00Z'}]};
const {todo, expired} = pickQuestions(inbox, {'MQ-20261115-163001-aaaa': 1}, now);
assert.deepEqual(todo.map(t => t.id), ['MQ-20261115-163000-abcd', 'MQ-20261115-163002-bbbb']);
assert.equal(todo[1].deep, true);
assert.deepEqual(expired.map(t => t.id), ['MQ-20261115-162000-ffff']);
assert.deepEqual(pickQuestions({schema: 'X'}, {}, now), {todo: [], expired: []});

// Paths and excerpts never leave the PC.
const card = {intent: 'KNOW', title: '찾은 근거 · Dropbox', evidence: [{path: 'WORKBENCH/README.md'}, {path: 'a/b.md'}],
  lines: ['승격 후보 FM-0d083d8927 [principle] 개인 AI 계정의 전체 대화 전문은 공유 Dropbox에 두지 않는다',
          '조각 README.md L19 — 개인 AI 계정의 전체 대화 전문·인증정보는',
          '원문 REVIEW.txt L9–L16 — ===== 발견 사항',
          '규칙[principle] 공유 폴더에 토큰을 두지 않는다 (WORKBENCH/README.md L19)',
          '대장 상태 VERIFYING · 근거 `10_PROJECTS/19-X086/AGP/04_OUTPUT/x.md` · C:\\Users\\YKH\\secret.txt']};
const a = sanitizeRuleCard(card);
const raw = JSON.stringify(a);
for (const bad of ['WORKBENCH/', 'README.md', 'REVIEW.txt', '10_PROJECTS', 'C:\\\\Users', '발견 사항', '대화 전문']) assert.ok(!raw.includes(bad), bad);
assert.equal(a.lines[0], '승격 후보 FM-0d083d8927 [principle] — 내용은 PC 대시보드에서');
assert.ok(a.lines.some(l => l.startsWith('규칙[principle] 공유 폴더에 토큰을 두지 않는다')));
assert.ok(a.lines.some(l => l.includes('원문 근거 2건은 PC 대시보드')));
assert.equal(a.evidenceCount, 2);
assert.ok(a.lines.length <= MAX_LINES);

const r = sanitizeRelay({model: 'haiku', seconds: 16.5, evidence: [{}, {}],
  lines: ['- **공통 거버넌스**는 공유 폴더에 둔다. (00_GOVERNANCE/ARCHIGROW_INITIAL_REVIEW_AND_DECISIONS_2026-11-05.md L68–L74)']});
assert.ok(!JSON.stringify(r).includes('00_GOVERNANCE'));
assert.ok(r.lines[0].includes('공통 거버넌스'));
assert.equal(stripPaths('규칙 (WORKBENCH/x.md L1) 끝'), '규칙 끝');

// Outbox stays bounded.
let box = null;
for (let i = 0; i < 30; i++) box = mergeOutbox(box, [{id: 'MQ-20261115-1630' + String(i).padStart(2, '0') + '-abcd', lines: ['x'.repeat(130)]}], 'T');
assert.equal(box.schema, OUTBOX_SCHEMA);
assert.equal(box.answers.length, 20);
assert.ok(Buffer.byteLength(JSON.stringify(box)) <= 40000);
console.log('TAKY_JARVIS_MOBILE_CORE_PASS');

// Commands (2026-11-15)
{
  const {validateCommand, pickCommands, mergeResults} = await import('./TAKY_JARVIS_MOBILE_CORE.mjs');
  const C = (id, action, params) => ({id, action, params, expiresAt: '2026-11-15T07:35:00Z'});
  assert.equal(validateCommand(C('MC-20261115-163000-abcd', 'recheck')).ok, true);
  assert.equal(validateCommand(C('MC-20261115-163000-abcd', 'run_usage_sync')).reason, 'NOT_ALLOWED_ON_MOBILE');   // L2 refused
  assert.equal(validateCommand(C('MC-20261115-163000-abcd', 'stop_runner')).reason, 'NOT_ALLOWED_ON_MOBILE');
  assert.equal(validateCommand(C('bad', 'recheck')).reason, 'BAD_ID');
  const okD = {to_role: 'USER', work_ids: ['AGW-20261105-0003'], rules: ['WAITING_USER'], confirmed: true};
  assert.deepEqual(validateCommand(C('MC-20261115-163000-abcd', 'dispatch', okD)).params, {to_role: 'USER', work_ids: ['AGW-20261105-0003'], rules: ['WAITING_USER']});
  assert.equal(validateCommand(C('MC-20261115-163000-abcd', 'dispatch', {...okD, confirmed: false})).reason, 'NOT_CONFIRMED');
  assert.equal(validateCommand(C('MC-20261115-163000-abcd', 'dispatch', {...okD, to_role: 'ROOT'})).reason, 'BAD_PARAMS');
  assert.equal(validateCommand(C('MC-20261115-163000-abcd', 'dispatch', {...okD, work_ids: ['../x']})).reason, 'BAD_PARAMS');
  assert.equal(validateCommand(C('MC-20261115-163000-abcd', 'dispatch', {...okD, rules: ['rm -rf']})).reason, 'BAD_PARAMS');
  const pc = pickCommands({commands: [C('MC-20261115-163000-aaaa', 'recheck'), C('MC-20261115-163000-bbbb', 'run_render_mining'),
    {...C('MC-20261115-162000-cccc', 'recheck'), expiresAt: '2026-11-15T07:20:00Z'}, C('MC-20261115-163000-dddd', 'brain_run')]}, {'MC-20261115-163000-dddd': 1}, now);
  assert.deepEqual(pc.todo.map(t => t.id), ['MC-20261115-163000-aaaa']);
  assert.deepEqual(pc.refused.map(t => t.reason), ['NOT_ALLOWED_ON_MOBILE']);
  assert.deepEqual(pc.expired.map(t => t.id), ['MC-20261115-162000-cccc']);
  const mr = mergeResults({schema: OUTBOX_SCHEMA, answers: [{id: 'MQ-x'}]}, [{id: 'MC-20261115-163000-aaaa', state: 'DONE'}], 'T');
  assert.equal(mr.answers.length, 1); assert.equal(mr.results.length, 1); assert.equal(mr.pollerAt, 'T');
  console.log('TAKY_JARVIS_MOBILE_COMMANDS_PASS');
}
