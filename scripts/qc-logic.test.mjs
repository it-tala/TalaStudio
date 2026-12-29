import assert from 'node:assert/strict';
import { test } from 'node:test';
import { currentStage, findPiece, measured, readyForQc, sameSize, tasks, verdict, withWaiting } from '../src/qc/logic.mjs';

const T = '2026-12-29';
const stage = (s, state, to = null, seen = null) => ({ stage: s, from: to, to, state, seen });
const item = (o = {}) => ({ id: 'i1', jo: 'JO-1', code: 'BW-316', differs: [], settled: false, drawing: null, target_date: null, order: [500, 600, 800],
  stages: [stage('component', 'done'), stage('assembly', 'doing', '2026-12-27'), stage('finishing', 'todo', '2026-12-31')], pieces: [{ id: 'p1', no: 1, code: 'BW-316-2612-03-1', need: 'full', state: 'waiting', open: 0, full: false, last: null }], ...o });
const data = (o) => ({ me: { id: 'u', name: 'Raka' }, items: [item(o)], issues: [] });
const at = '2026-12-29T03:00:00Z';

test('a measurement: inside, on the line, outside, comma, nonsense', () => {
  const l = { how: 'near', target: 500, tol: 2 };
  assert.deepEqual(['502', '497,9', '', 'abc', '1e9'].map((x) => measured(l, x)), [true, false, null, null, null]);
  assert.equal(measured({ how: 'most', tol: 12 }, '12.1'), false);
});
test('a form says what is empty and what is wrong; parts that may stay empty do not count', () => {
  const targets = [{ key: 'l', label: 'Length', how: 'near', target: 5, tol: 1, must: true }, { key: 'm', label: 'Moisture', how: 'most', tol: 12, must: false }], questions = [{ key: 'a', label: 'Joints' }, { key: 'b', label: 'Weave' }];
  assert.deepEqual(verdict({ targets, questions, dims: {}, answers: { a: 'issue' } }), { missing: 2, bad: ['Joints'] });
  assert.deepEqual(verdict({ targets, questions, dims: { l: '5', m: '13' }, answers: { a: 'good', b: 'na' } }), { missing: 0, bad: ['Moisture'] });
});
test('the stage in progress is a task until QC saw it, and again after three days or news', () => {
  const kinds = (o) => tasks([item(o)], [], T).map((x) => x.kind);
  assert.equal(currentStage(item()).stage, 'assembly'); assert.deepEqual(kinds(), ['stage']);
  const seen = (state, day) => ({ stages: [stage('component', 'done'), stage('assembly', 'doing', null, { state, at: `${day}T03:00:00Z` }), stage('finishing', 'todo')] });
  assert.deepEqual(kinds(seen('doing', '2026-12-28')), []); assert.deepEqual(kinds(seen('doing', '2026-12-26')), ['stage']); assert.deepEqual(kinds(seen('todo', '2026-12-29')), ['stage']);
});
test('finishing done: the final check, unless QC saw that it is not', () => {
  const done = { stages: [stage('finishing', 'done')] };
  assert.equal(tasks([item(done)], [], T)[0].kind, 'final');
  assert.equal(readyForQc(item({ stages: [stage('finishing', 'done', null, { state: 'doing', at })] })), false);
});
test('data that differs is a task only for work that is near and not decided', () => {
  const k = (o) => tasks([item({ differs: ['revision'], stages: [], ...o })], [], T).length;
  assert.equal(k({}), 0); assert.equal(k({ target_date: '2027-01-29' }), 1); assert.equal(k({ target_date: '2027-01-29', settled: true }), 0);
});
test('work that is not sent yet counts: check, repair, recheck', () => {
  const check = { type: 'check', id: 'c', piece: 'p1', kind: 'full', result: 'rework', bad: ['Length'], due_on: T, at };
  let d = withWaiting(data(), [check]); assert.equal(d.items[0].pieces[0].state, 'repair'); assert.equal(d.issues[0].what, 'Length');
  d = withWaiting({ ...d, issues: [{ ...d.issues[0], id: 'x' }] }, [{ type: 'recheck', id: 'r', issue: 'x', ok: true, at }]); assert.equal(d.items[0].pieces[0].state, 'passed');
  d = withWaiting(data(), [{ ...check, kind: 'quick', result: 'pass' }]); assert.equal(d.items[0].pieces[0].state, 'waiting', 'the first piece needs the full measuring');
  d = withWaiting(data(), [{ ...check, failed: 'no' }]); assert.equal(d.items[0].pieces[0].state, 'waiting', 'what was refused does not count');
});
test('sizes the other way round are the same; a label or a typed code finds its piece', () => {
  assert.ok(sameSize([2010, 2130, 1050], ['2130', '2010', '1050'])); assert.ok(!sameSize([1, 2, 3], [3, 2, 1]));
  for (const x of ['https://talastudio.net/qc/#p/BW-316-2612-03-1', ' bw-316-2612-03-1 ']) assert.equal(findPiece(data().items, x).piece.id, 'p1');
  assert.equal(findPiece(data().items, 'https://example.com'), null);
});
