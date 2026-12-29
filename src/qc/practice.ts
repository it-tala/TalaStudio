// The stand-in for the database while practising: made-up orders and the same rules (logic.mjs). See mode.ts.
import * as store from './store';
import * as L from './logic.mjs';
import type { Answer } from './door';
import type { Act, Data, Issue, Item, Size, Stage, Target } from './store';

export const PIN = '123456';
const ME = { id: 'practice-qc', name: 'Practice QC' }, HEAD = 'Head of production';
type Kept = { data: Data; signed: boolean; done: string[] };
type Kind = 'chair' | 'table' | 'case';
const q = (key: string, label: string) => ({ key, label });
const conf: Data['conf'] = {
  repair_days: 3,
  quick: [q('item', 'Right item, matches the drawing'), q('colour', 'Colour and sheen match the approved panel'), q('surface', 'Surface clean: no runs, dust or sanding marks'), q('joints', 'Joints tight, no gaps or glue'), q('stable', 'Stands flat, does not rock'), q('moving', 'Doors, drawers and fittings work'), q('cracks', 'No splits, cracks or open knots')],
  finish: [q('f_colour', 'Colour matches the approved panel'), q('f_sheen', 'Sheen matches'), q('f_runs', 'No runs, drips, orange peel or dust'), q('f_sanding', 'No sanding marks, scratches or swirls'), q('f_edges', 'Edges, ends and underside sealed'), q('f_endgrain', 'End grain sealed, no white spots')],
  fit: [q('c_joints', 'Joints tight, no gaps or glue squeeze-out'), q('c_square', 'Square and plumb, no twist'), q('c_moving', 'Doors, drawers and fittings work'), q('c_glides', 'Glides fitted, screws not visible'), q('c_weave', 'Weaving or upholstery tight, ends hidden'), q('c_cracks', 'No splits, cracks or open knots')],
  shots: { full: [q('overall', 'Three quarter view'), q('front', 'Front'), q('side', 'Side'), q('joints', 'Joints and corners')], quick: [q('front', 'Front'), q('under', 'Underside'), q('finish', 'Finish close-up')] },
};
const near = (key: string, label: string, target: number, tol: number, must: boolean): Target => ({ key, label, target, tol, how: 'near', must, unit: 'mm' });
const most = (key: string, label: string, tol: number, must = true, unit = 'mm'): Target => ({ key, label, target: null, tol, how: 'most', must, unit });
const targets = ([l, w, h]: Size): Target[] => [near('l', 'Overall length', l, 2, true), near('w', 'Overall width or depth', w, 2, true), near('h', 'Overall height', h, 2, true), most('diagonal', 'Difference between the diagonals', 2), most('flat', 'Flatness', 1), most('rock', 'Rocking', 1), most('moisture', 'Moisture', 12, false, '%'), near('p1l', 'Front Leg, length', h - 25, 1, false), near('p1w', 'Front Leg, width', 45, 1, false)];

function fresh(): Kept {
  const today = L.dayOf(Date.now()), d = (n: number) => L.addDays(today, n), at = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
  const stage = (s: Stage['stage'], from: number, to: number, state: Stage['state']): Stage => ({ stage: s, from: d(from), to: d(to), state, seen: null });
  const make = (n: number, code: string, name: string, size: Size, qty: number, stages: Stage[], more: Partial<Item> = {}): Item => ({
    id: `try-${n}`, jo: `JO-TRY-0${n}`, code, name, collection: name.split(' ')[0], qty, period: 'TRY', run: 'Practice orders', target_date: d(12), rev: 3, order: size, product: size, drawing: null, use: null, differs: [], settled: false,
    drawings: [{ id: `try-${n}-r3`, rev: 3, title: `${code} R3`, in_order: true, newest: true, file: `draw-${n}-3` }],
    pieces: Array.from({ length: qty }, (_, k) => ({ id: `try-${n}-${k + 1}`, no: k + 1, code: `${code}-TRY-0${n}-${k + 1}`, need: k ? 'quick' as const : 'full' as const, state: 'waiting' as const, open: 0, full: false, last: null })), stages, targets: targets(size), ...more });
  const items = [
    make(1, 'BW-316', 'Beechwood Dining Chair', [550, 620, 860], 2, [stage('component', -14, -11, 'done'), stage('assembly', -10, -7, 'done'), stage('finishing', -6, -1, 'done')]),
    make(2, 'BW-301', 'Beechwood Dining Table', [2400, 1100, 750], 1, [stage('component', -10, -6, 'done'), stage('assembly', -5, -2, 'doing'), stage('finishing', -1, 3, 'todo')]),
    make(3, 'BW-310', 'Beechwood Buffet', [1800, 450, 800], 1, [stage('component', -3, 1, 'doing'), stage('assembly', 2, 5, 'todo'), stage('finishing', 6, 9, 'todo')], { differs: ['revision'], drawings: [{ id: 'try-3-r4', rev: 4, title: 'BW-310 R4', in_order: false, newest: true, file: 'draw-3-4' }, { id: 'try-3-r3', rev: 3, title: 'BW-310 R3', in_order: true, newest: false, file: 'draw-3-3' }] }),
    make(4, 'CA-103', 'Calabasas Night Table', [600, 450, 550], 4, [stage('component', -16, -13, 'done'), stage('assembly', -12, -9, 'done'), stage('finishing', -8, -3, 'done')]),
  ];
  const [one, two] = items[3].pieces;
  Object.assign(one, { full: true, state: 'passed', last: { id: 'try-c1', kind: 'full', result: 'pass', at: at(-2), by: ME.name } });
  Object.assign(two, { state: 'repair', open: 1, last: { id: 'try-c2', kind: 'quick', result: 'rework', at: at(-2), by: ME.name } });
  const issue: Issue = { id: 'try-issue', item: 'try-4', piece: two.id, part: 'Top', what: 'Scratch or dent', severity: 'major', note: 'Scratch of 4 cm on the front edge of the top.', due_on: today, status: 'open', at: at(-2), by: ME.name, rechecks: [], photos: [] };
  return { signed: false, done: [], data: { me: ME, tablet: 'Practice tablet', at: new Date().toISOString(), conf, items, issues: [issue] } };
}
const load = async () => (await store.get<Kept>('kv', 'practice')) ?? fresh();
const write = (k: Kept) => store.put('kv', k, 'practice');
export const startOver = () => store.wipe();
export const done = async () => (await load()).done;

function apply(k: Kept, a: Act) {
  if (a.type === 'check') { // in words, as the database writes them
    const i = k.data.items.find((x) => x.pieces.some((p) => p.id === a.piece))!, full = a.kind === 'full', dims = (a.dims ?? {}) as Record<string, string>, answers = (a.answers ?? {}) as Record<string, string>;
    a = { ...a, bad: [...(full ? i.targets : []).filter((t) => L.measured(t, dims[t.key]) === false).map((t) => `${t.label} ${dims[t.key]} ${t.unit}, should be ${t.how === 'near' ? t.target : `at most ${t.tol}`}`), ...(full ? [...conf.finish, ...conf.fit] : conf.quick).filter((x) => answers[x.key] === 'issue').map((x) => `Not good: ${x.label}`)] };
  }
  const d = L.withWaiting(k.data, [a]) as Data, shots = ((a.photos as { id: string; shot: string }[]) ?? []).map((p) => ({ id: p.id, shot: p.shot, ready: false }));
  for (const x of d.issues) if (x.unsent) { x.id = a.id; delete x.unsent; x.photos = shots; }
  if (a.type === 'recheck') d.issues.find((x) => x.id === a.issue)?.photos.push(...shots);
  if (a.type === 'sizes') { // the lead is played by the app: the newest drawing counts
    const i = d.items.find((x) => x.id === a.item)!, g = i.drawings.find((x) => x.newest)!;
    i.use = { size: i.drawing!.size, drawing: g.id, note: `Practice: the app answers for the lead and takes your sizes from R${g.rev}.`, at: a.at }; i.settled = true; i.targets = targets(i.use.size);
    if (!L.sameSize(i.order, i.use.size) && !i.differs.includes('drawing')) i.differs.push('drawing');
  }
  k.data = d; k.done = [...new Set([...k.done, a.type, ...(a.type === 'check' ? [`check-${a.result}`] : [])])];
}
export async function door(p: Record<string, any>): Promise<Answer> {
  const k = await load();
  if (p.do === 'sign_in') { if (p.pin !== PIN) return { status: 'sign_in', error: `The PIN for practice is ${PIN}.` }; k.signed = true; await write(k); return { status: 'ok' }; }
  if (p.do === 'sign_out') { k.signed = false; await write(k); }
  if (!k.signed) return { status: 'sign_in', people: [ME], tablet: k.data.tablet };
  if (p.do === 'push') { for (const a of p.acts as Act[]) apply(k, a); await write(k); return { status: 'ok', acts: (p.acts as Act[]).map((a) => ({ id: a.id, ok: true })) }; }
  if (p.do === 'photo_put') return { status: 'ok', path: p.id };
  if (p.do === 'photo_done') { for (const x of k.data.issues) for (const f of x.photos) if (f.id === p.id) f.ready = true; await write(k); return { status: 'ok', stored: true }; }
  if (p.do === 'pull') return { status: 'ok', ...structuredClone(k.data), at: new Date().toISOString() };
  return { status: 'ok' };
}
export const putPhoto = (id: string, blob: Blob) => store.put('kv', blob, `photo-${id}`).then(() => {});
export async function getFile(id: string): Promise<Blob | null> {
  const m = /^draw-(\d)-(\d)$/.exec(id); if (!m) return (await store.get<Blob>('kv', `photo-${id}`)) ?? null;
  const i = fresh().data.items[Number(m[1]) - 1], size: Size = m[1] === '3' && m[2] === '4' ? [1800, 480, 820] : i.order;
  return sheet(`${i.code}  ${i.name}`, `Shop drawing R${m[2]}`, size, m[1] === '1' ? 'chair' : m[1] === '2' ? 'table' : 'case');
}
/** A picture to go on with where no camera is at hand. */
export async function samplePhoto(name: string): Promise<Blob> {
  const c = document.createElement('canvas'); c.width = 900; c.height = 675; const g = c.getContext('2d')!;
  g.fillStyle = '#d9cdbf'; g.fillRect(0, 0, 900, 675); g.fillStyle = '#8d6f52'; g.fillRect(230, 250, 440, 40); g.fillRect(250, 290, 36, 250); g.fillRect(614, 290, 36, 250); g.fillStyle = '#2b2119'; g.font = '600 40px sans-serif'; g.textAlign = 'center'; g.fillText(name, 450, 120); g.font = '28px sans-serif'; g.fillText('Sample photo', 450, 170);
  return new Promise((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.8));
}

/** One A3 page with three views and the overall sizes. */
function sheet(title: string, sub: string, [l, w, h]: Size, kind: Kind): Blob {
  const o: string[] = [], n = (x: number) => x.toFixed(1), box = (x: number, y: number, a: number, b: number) => o.push(`${n(x)} ${n(y)} ${n(a)} ${n(b)} re S`), line = (a: number, b: number, c: number, d: number) => o.push(`${n(a)} ${n(b)} m ${n(c)} ${n(d)} l S`);
  const text = (x: number, y: number, s: string, z = 14) => o.push(`BT /F1 ${z} Tf ${n(x)} ${n(y)} Td (${s.replace(/[()\\]/g, '')}) Tj ET`);
  const k = Math.min(480 / l, 230 / w, 300 / h), L_ = l * k, W = w * k, H = h * k, x0 = 110, y0 = 400, x1 = x0 + 620;
  const view = (x: number, a: number, front: boolean) => {
    if (kind === 'table') { box(x, y0 + H - 12, a, 12); box(x + a * 0.06, y0, 14, H - 12); box(x + a * 0.94 - 14, y0, 14, H - 12); }
    else if (kind === 'chair') { const seat = H * 0.52; if (front) { box(x, y0, 9, H); box(x + a - 9, y0, 9, H); box(x + 9, y0 + H - 40, a - 18, 40); } else { box(x, y0, 9, seat); box(x + a - 11, y0, 11, H); } box(x, y0 + seat, a, 14); }
    else { box(x, y0 + 18, a, H - 18); box(x + 8, y0, 10, 18); box(x + a - 18, y0, 10, 18); if (front) { const m = Math.max(2, Math.round(a / 130)); for (let j = 1; j < m; j++) line(x + (a * j) / m, y0 + 18, x + (a * j) / m, y0 + H - 8); line(x, y0 + H - 8, x + a, y0 + H - 8); } }
  };
  const wide = (x: number, y: number, a: number, s: string) => { line(x, y, x + a, y); line(x, y - 5, x, y + 5); line(x + a, y - 5, x + a, y + 5); text(x + a / 2 - 16, y - 20, s, 16); };
  o.push('1.2 w'); box(30, 30, 1130, 782); view(x0, L_, true); view(x1, W, false); box(x0, 95, L_, W);
  line(x0 - 22, y0, x0 - 22, y0 + H); line(x0 - 27, y0, x0 - 17, y0); line(x0 - 27, y0 + H, x0 - 17, y0 + H); text(x0 - 66, y0 + H / 2, String(h), 16);
  wide(x0, y0 - 22, L_, String(l)); wide(x1, y0 - 22, W, String(w)); text(x0, y0 + H + 18, 'Front'); text(x1, y0 + H + 18, 'Side'); text(x0, 95 + W + 8, 'Top');
  box(720, 30, 440, 170); text(740, 165, title, 18); text(740, 135, sub, 18); text(740, 105, `Overall ${l} x ${w} x ${h} mm`, 16); text(740, 75, 'Length x width x height'); text(740, 48, 'Practice drawing, not for production');
  const s = o.join('\n'), parts = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 1190 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${s.length}>>\nstream\n${s}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let f = '%PDF-1.4\n'; const at = parts.map((p, j) => { const here = f.length; f += `${j + 1} 0 obj\n${p}\nendobj\n`; return here; }), x = f.length;
  f += `xref\n0 6\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return new Blob([f], { type: 'application/pdf' });
}
