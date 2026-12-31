// The visitor's container in the browser: what is in it (localStorage), the catalog, and the packing worker.
import type { Piece } from './catalog';
import { typesOf } from './pack.mjs';
import { boxes, defaultBox, loading, rules, type BoxId } from '../../data/shop';

export type Line = { code: string; wood: string; fabric: string | null; qty: number };
export type Cart = { box: BoxId; lines: Line[] };
export type Load = { len: number; placed: { x: number; y: number; z: number; l: number; w: number; h: number; id: string; kg: number; no: number }[] };
export type Plan = { loads: Load[]; rest: { id: string; n: number }[] };

const KEY = 'ts_container';
const MAX = 999;
export function cart(): Cart {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (c && Array.isArray(c.lines)) {
      return { box: boxes.some((b) => b.id === c.box) ? c.box : defaultBox, lines: c.lines.filter((l: Line) => typeof l?.code === 'string' && Number.isInteger(l.qty) && l.qty > 0) };
    }
  } catch { /* a private window without storage: starts empty */ }
  return memory;
}
let memory: Cart = { box: defaultBox, lines: [] };
export function save(c: Cart) {
  memory = c;
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* kept for this page only */ }
  document.dispatchEvent(new CustomEvent('ts-cart'));
}
const same = (a: Line, b: Line) => a.code === b.code && a.wood === b.wood && a.fabric === b.fabric;
export function add(line: Line) {
  const c = cart(), at = c.lines.find((l) => same(l, line));
  if (at) at.qty = Math.min(MAX, at.qty + line.qty); else c.lines.push({ ...line });
  save(c);
}
export function setQty(i: number, qty: number) {
  const c = cart();
  if (qty <= 0) c.lines.splice(i, 1); else c.lines[i].qty = Math.min(MAX, qty);
  save(c);
}
export const count = (c = cart()) => c.lines.reduce((n, l) => n + l.qty, 0);
export const pieces = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'piece' : 'pieces'}`;

// The minimum counts one piece in one wood finish, over all its fabrics
export const inRun = (lines: Line[], l: Line) => lines.filter((x) => x.code === l.code && x.wood === l.wood).reduce((n, x) => n + x.qty, 0);
export const short = (lines: Line[], l: Line) => (rules.minimum ? Math.max(0, rules.minimum - inRun(lines, l)) : 0);

let list: Promise<Map<string, Piece>> | null = null;
export const catalog = () => (list ??= fetch('/shop-catalog.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
  .then((all: Piece[]) => new Map(all.map((p) => [p.code, p]))).catch((e) => { list = null; throw e; }));

let worker: Worker | null = null, next = 0;
const waiting = new Map<number, (p: Plan) => void>();
export async function plan(lines: Line[], box: BoxId): Promise<Plan> {
  const all = await catalog(), counts: Record<string, number> = {};
  lines.forEach((l) => { counts[l.code] = (counts[l.code] ?? 0) + l.qty; });
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { waiting.get(e.data.id)?.(e.data.plan); waiting.delete(e.data.id); };
  }
  const id = ++next;
  return new Promise((done) => {
    waiting.set(id, done);
    worker!.postMessage({ id, types: typesOf(counts, (c: string) => all.get(c)), box: boxes.find((b) => b.id === box), rule: loading });
  });
}
export const boxOf = (id: BoxId) => boxes.find((b) => b.id === id)!;
// The share of a container's loading length that is used, in per cent
export const filled = (load: Load | undefined, id: BoxId) => (load ? Math.min(100, Math.round((load.len / (boxOf(id).l - loading.door)) * 100)) : 0);
export const mm = (s: [number, number, number] | null) => (s ? `${s.join(' × ')} mm` : 'Size to confirm');
export const codeOf = (p: Piece) => (rules.cartonPrefix[p.slug] ? `${rules.cartonPrefix[p.slug]}-${p.no}` : p.no);
