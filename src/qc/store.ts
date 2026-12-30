// What the tablet keeps by itself, so that the app works without internet: the last list, forms that are not finished, work and photos that are not sent, drawings.
import { practice } from './mode';
let db: Promise<IDBDatabase> | null = null;
const STORES = ['kv', 'acts', 'photos', 'files'] as const;
type Store = (typeof STORES)[number];
function open() {
  return (db ??= new Promise((ok, no) => {
    const r = indexedDB.open(practice ? 'tala-qc-practice' : 'tala-qc', 1);
    r.onupgradeneeded = () => { for (const s of STORES) r.result.createObjectStore(s, s === 'acts' ? { keyPath: 'n', autoIncrement: true } : undefined); };
    r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); };
  }));
}
// practising also works where the browser gives no storage: then it lasts until the page is closed
const mem = { on: false, n: 0, kv: new Map(), acts: new Map(), photos: new Map(), files: new Map() };
const memory = { get: (s: Store, k: any) => mem[s].get(k), getAll: (s: Store) => [...mem[s].values()], getAllKeys: (s: Store) => [...mem[s].keys()], put: (s: Store, v: any, k?: any) => { const key = k ?? v.n ?? ++mem.n; mem[s].set(key, s === 'acts' ? { ...v, n: key } : v); return key; }, delete: (s: Store, k: any) => { mem[s].delete(k); }, clear: (s: Store) => mem[s].clear() };
const noStorage = async () => { if (practice && !mem.on) await open().catch(() => { mem.on = true; }); return mem.on; };
async function run<T>(s: Store, mode: IDBTransactionMode, f: (o: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  if (await noStorage()) { const o = Object.fromEntries(Object.entries(memory).map(([k, g]) => [k, (...a: any[]) => ({ result: (g as any)(s, ...a) })])); return (f(o as any) as any).result; }
  const t = (await open()).transaction(s, mode); const r = f(t.objectStore(s));
  return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error ?? r.error); });
}
export const get = <T>(s: Store, k: IDBValidKey) => run<T | undefined>(s, 'readonly', (o) => o.get(k));
export const all = <T>(s: Store) => run<T[]>(s, 'readonly', (o) => o.getAll());
export const keys = (s: Store) => run<IDBValidKey[]>(s, 'readonly', (o) => o.getAllKeys());
export const put = (s: Store, v: unknown, k?: IDBValidKey) => run(s, 'readwrite', (o) => o.put(v, k));
export const del = (s: Store, k: IDBValidKey) => run(s, 'readwrite', (o) => o.delete(k) as IDBRequest<undefined>);
export const wipe = async () => { for (const s of STORES) await run(s, 'readwrite', (o) => o.clear() as IDBRequest<undefined>); };
/** One finished form: the work and its photos are saved together or not at all. */
export async function keep(act: Act, photos: { id: string; blob: Blob }[], draft: string) {
  if (await noStorage()) { for (const p of photos) memory.put('photos', { id: p.id, blob: p.blob, act: act.id, person: act.person }, p.id); memory.put('acts', act); memory.delete('kv', draft); return; }
  const t = (await open()).transaction(['acts', 'photos', 'kv'], 'readwrite');
  t.objectStore('acts').add(act); for (const p of photos) t.objectStore('photos').put({ id: p.id, blob: p.blob, act: act.id, person: act.person }, p.id); t.objectStore('kv').delete(draft);
  return new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
}

export type Act = { n?: number; id: string; type: string; person: string; at: string; failed?: string; [k: string]: unknown };
export type Size = [number, number, number];
export type Target = { key: string; label: string; target: number | null; tol: number; how: 'near' | 'most'; must: boolean; unit: string };
export type Piece = { id: string; no: number; code: string; need: 'full' | 'quick'; state: 'waiting' | 'repair' | 'passed'; open: number; full: boolean; last?: { id: string; kind: string; result: string; at: string; by: string } | null };
export type Stage = { stage: 'component' | 'assembly' | 'finishing'; from: string | null; to: string | null; state: 'todo' | 'doing' | 'done'; seen: { state: 'todo' | 'doing' | 'done'; at: string; with: string; agreed: boolean; finish_on: string | null; note: string | null; by: string } | null };
export type Drawing = { id: string; rev: number | null; title: string; in_order: boolean; newest: boolean; file: string | null };
export type Item = { id: string; jo: string; code: string; name: string; collection: string; qty: number; period: string; run: string; target_date: string | null; rev: number | null; order: Size; product: Size | null; drawing: { size: Size; by: string; at: string } | null; use: { size: Size; drawing: string | null; note: string | null; at: string } | null; differs: ('product' | 'drawing' | 'revision')[]; settled: boolean; drawings: Drawing[]; pieces: Piece[]; stages: Stage[]; targets: Target[] };
export type Issue = { id: string; item: string; piece: string | null; part?: string | null; what: string; severity: 'minor' | 'major' | 'critical'; note: string | null; due_on: string; status: 'open' | 'closed'; at: string; by: string | null; closed_at?: string | null; closed_by?: string | null; rechecks: { ok: boolean; note: string | null; at: string; by: string }[]; photos: { id: string; shot: string | null; ready: boolean }[]; unsent?: boolean };
export type Line = { key: string; label: string };
export type Data = { me: { id: string; name: string }; tablet: string; at: string; conf: { repair_days: number; quick: Line[]; finish: Line[]; fit: Line[]; shots: { quick: Line[]; full: Line[] } }; items: Item[]; issues: Issue[] };
