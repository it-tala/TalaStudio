// The rules of the QC app that need no screen: what is still to do, how work that is not sent yet already counts, and what a measurement says.
// Tested in scripts/qc-logic.test.mjs. The database decides in the end (talastudio-supabase, migration *_qc_app.sql); these rules say the same.

const RANK = { todo: 0, doing: 1, done: 2 };
export const STAGE = { component: 'Components', assembly: 'Assembly', finishing: 'Finishing' };
export const STATE = { todo: 'Not started', doing: 'In progress', done: 'Done' };

/** @param {number} n */
export const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const dayOf = (at) => new Date(new Date(at).getTime() + 7 * 3600e3).toISOString().slice(0, 10); // the workshop is in WIB
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

/** One measurement: true, false, or null while it is empty or not a number. */
export function measured(target, raw) {
  const s = String(raw ?? '').trim().replace(',', '.');
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return null;
  const v = Number(s);
  return target.how === 'near' ? Math.abs(v - target.target) <= target.tol + 1e-9 : v <= target.tol + 1e-9;
}
export const badNumber = (raw) => String(raw ?? '').trim() !== '' && !/^\d{1,5}([.,]\d{1,2})?$/.test(String(raw).trim());

/** What a filled-in form says: how many places are empty and what is wrong.
 * @param {{targets?: any[], questions?: {key: string, label: string}[], dims?: Record<string, string>, answers?: Record<string, string>}} f */
export function verdict({ targets = [], questions = [], dims = {}, answers = {} }) {
  /** @type {string[]} */ const bad = []; let missing = 0;
  for (const t of targets) { const m = measured(t, dims[t.key]); if (m === null) { if (t.must || badNumber(dims[t.key])) missing++; } else if (!m) bad.push(t.label); }
  for (const q of questions) { const a = answers[q.key]; if (!a) missing++; else if (a === 'issue') bad.push(q.label); }
  return { missing, bad };
}

/** The state of a stage: what QC saw counts before what the workshop reported. */
export const stageNow = (s) => s.seen?.state ?? s.state;
/** The stage the work is in, or null when nothing has started. 'finishing' done = ready for the final check. */
export function currentStage(item) {
  let at = null;
  for (const s of item.stages) if (Math.max(RANK[s.state], RANK[s.seen?.state ?? 'todo']) > 0) at = s;
  return at;
}
export const readyForQc = (item) => { const f = item.stages.find((s) => s.stage === 'finishing'); return !!f && (f.seen ? stageNow(f) === 'done' : f.state === 'done'); };
/** Work has begun, or begins within a month before the target date. */
export const isNear = (item, today) => !!currentStage(item) || item.stages.some((s) => s.from && s.from <= addDays(today, 14)) || (!!item.target_date && addDays(item.target_date, -31) <= today);

/** The list on the first screen, most urgent first. */
export function tasks(items, issues, today) {
  const out = [];
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const s of issues) if (s.status === 'open' && s.due_on <= addDays(today, 1) && byId.has(s.item)) out.push({ kind: 'repair', group: 'now', due: s.due_on, item: byId.get(s.item), issue: s });
  for (const i of items) {
    const waiting = i.pieces.filter((p) => p.state === 'waiting');
    if (readyForQc(i) && waiting.length) { out.push({ kind: 'final', group: 'now', due: i.stages.find((s) => s.stage === 'finishing')?.to ?? null, item: i, piece: waiting[0], count: waiting.length }); continue; }
    const s = currentStage(i);
    if (s && waiting.length) {
      const old = s.seen ? daysBetween(dayOf(s.seen.at), today) : null;
      if (old === null || old >= 3 || RANK[s.state] > RANK[s.seen.state]) out.push({ kind: 'stage', group: 'stage', due: s.to ?? null, item: i, stage: s });
    }
  }
  for (const i of items) if (i.differs.length && !i.settled && !i.drawing && isNear(i, today)) out.push({ kind: 'data', group: 'data', due: null, item: i });
  return out.sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9') || a.item.jo.localeCompare(b.item.jo));
}

/** Work that is saved on the tablet but not sent yet already shows on every screen. */
export function withWaiting(data, acts) {
  if (!data || !acts.length) return data;
  const d = structuredClone(data);
  const item = (id) => d.items.find((i) => i.id === id);
  const pieceOf = (id) => { for (const i of d.items) { const p = i.pieces.find((x) => x.id === id); if (p) return [i, p]; } return [null, null]; };
  const again = (p) => { // the same rule as qc.items
    p.open = d.issues.filter((s) => s.piece === p.id && s.status === 'open').length;
    p.state = p.open ? 'repair' : !p.last || (p.need === 'full' && !p.full) ? 'waiting' : 'passed';
  };
  for (const a of acts) {
    if (a.failed) continue;
    if (a.type === 'check') {
      const [i, p] = pieceOf(a.piece); if (!p) continue;
      p.last = { id: a.id, kind: a.kind, result: a.result, at: a.at, by: data.me.name }; if (a.kind === 'full') p.full = true;
      if (a.result !== 'pass') d.issues.push({ id: `wait-${a.id}`, item: i.id, piece: p.id, what: (a.bad ?? []).join('; ') || 'See the note', severity: a.result === 'fail' ? 'critical' : 'major', note: a.note, due_on: a.due_on, status: 'open', at: a.at, by: data.me.name, rechecks: [], photos: [], unsent: true });
      again(p);
    } else if (a.type === 'issue') {
      const [i, p] = a.piece ? pieceOf(a.piece) : [item(a.item), null]; if (!i) continue;
      d.issues.push({ id: a.id, item: i.id, piece: a.piece ?? null, part: a.part, what: a.what, severity: a.severity, note: a.note, due_on: a.due_on, status: 'open', at: a.at, by: data.me.name, rechecks: [], photos: [], unsent: true });
      if (p) again(p);
    } else if (a.type === 'recheck') {
      const s = d.issues.find((x) => x.id === a.issue); if (!s) continue;
      const [, p] = pieceOf(s.piece);
      s.rechecks.push({ ok: a.ok, note: a.note, at: a.at, by: data.me.name });
      if (a.ok) { s.status = 'closed'; s.closed_at = a.at; s.closed_by = data.me.name; } else s.due_on = a.due_on;
      if (p) again(p);
    } else if (a.type === 'stage') {
      const s = item(a.item)?.stages.find((x) => x.stage === a.stage); if (s) s.seen = { state: a.state, at: a.at, with: a.with, agreed: a.agreed, finish_on: a.finish_on, note: a.note, by: data.me.name };
    } else if (a.type === 'sizes') {
      const i = item(a.item); if (!i) continue;
      i.drawing = { size: a.size.map((x) => Number(String(x).replace(',', '.'))), by: data.me.name, at: a.at };
      i.settled = false; i.differs = i.differs.filter((x) => x !== 'drawing'); if (!sameSize(i.order, i.drawing.size)) i.differs.push('drawing');
    }
  }
  return d;
}

/** Length and width are written the other way round on some beds. */
export function sameSize(a, b) {
  const k = ([x, y, z]) => [Math.max(x, y), Math.min(x, y), z].join();
  return k(a.map(Number)) === k(b.map(Number));
}
/** The drawing QC works from: the one the lead chose, else the one in the order. */
export const drawingOf = (item) => item.drawings.find((g) => g.id === item.use?.drawing) ?? item.drawings.find((g) => g.in_order) ?? item.drawings[0] ?? null;
/** The piece a label or typed code means. A label holds an address that ends with the code. */
export function findPiece(items, text) {
  const t = String(text).trim().toUpperCase().replace(/^.*#P\//, '');
  for (const i of items) for (const p of i.pieces) if (p.code.toUpperCase() === t) return { item: i, piece: p };
  return null;
}
