// Keeps the tablet and the database equal: sends finished work in order, then its photos, then reads the list again and keeps the drawings for use without internet.
import { door, forgetKey, getFile, Offline, putPhoto, type Answer } from './door';
import * as store from './store';
import { drawingOf, withWaiting } from './logic.mjs';
import type { Act, Data } from './store';

export const VERSION = '1.0';
export const s = {
  status: 'start' as 'start' | Answer['status'], code: '', people: [] as { id: string; name: string }[], tablet: '', online: true, busy: false,
  raw: null as Data | null, data: null as Data | null, acts: [] as Act[], photos: 0, place: 'off' as 'on' | 'off' | 'blocked', lastSync: 0,
};
let changed: () => void = () => {};
export const onChange = (f: () => void) => { changed = f; };

const reread = async () => {
  s.acts = await store.all<Act>('acts'); s.photos = (await store.keys('photos')).length;
  s.data = withWaiting(s.raw, s.acts.filter((a) => a.person === s.raw?.me.id)) as Data | null;
};
async function take(a: Answer): Promise<boolean> {
  s.online = true;
  if (a.status === 'unknown') { s.status = 'start'; return false; }
  if (a.status === 'removed') { // a tablet that was removed keeps no orders and no drawings
    await store.wipe(); forgetKey(); s.raw = s.data = null; s.acts = []; s.photos = 0; s.status = 'removed'; return false;
  }
  s.status = a.status;
  if (a.status === 'waiting') s.code = a.code ?? '';
  if (a.status === 'sign_in') { if (a.people) s.people = a.people; if (a.tablet) s.tablet = a.tablet; s.raw = s.data = null; await store.del('kv', 'data'); }
  return a.status === 'ok';
}

export async function start() {
  s.raw = (await store.get<Data>('kv', 'data')) ?? null;
  s.place = (await store.get<'on'>('kv', 'place')) ?? 'off';
  if (s.raw) { s.status = 'ok'; s.tablet = s.raw.tablet; }
  await reread(); changed();
  await sync(true);
  addEventListener('online', () => void sync(true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void sync(true); });
  setInterval(() => { if (!document.hidden) void sync(s.status !== 'ok'); }, 20000);
}

let lastHello = 0, running: Promise<void> | null = null, again = false;
/** One round. `now`: also when the last one was a moment ago. */
export function sync(now = false): Promise<void> {
  if (running) { again ||= now; return running; }
  if (!now && !s.acts.some((a) => !a.failed) && !s.photos && Date.now() - s.lastSync < 120000) return Promise.resolve();
  running = round().catch((e) => { if (e instanceof Offline) s.online = false; else console.error(e); }).finally(() => { running = null; s.busy = false; changed(); if (again) { again = false; void sync(true); } });
  return running;
}
async function round() {
  if (s.status === 'removed') return;
  s.busy = true;
  if (s.status !== 'ok' || Date.now() - lastHello > 300000) { if (!(await take(await door(await hello())))) return; lastHello = Date.now(); }
  if (!(await sendActs())) return;
  await sendPhotos();
  const a = await door({ do: 'pull' });
  if (!(await take(a))) return;
  s.raw = a as unknown as Data; s.tablet = s.raw.tablet; s.lastSync = Date.now();
  await store.put('kv', s.raw, 'data'); await reread(); changed();
  void keepDrawings();
}
async function hello() {
  const bat = await (navigator as any).getBattery?.().catch(() => null);
  const place = s.place === 'on' ? await where() : null;
  return { do: 'hello', name: /Android [\d.]+; ([^;)]+)/.exec(navigator.userAgent)?.[1] ?? 'Tablet', version: VERSION, battery: bat ? String(Math.round(bat.level * 100)) : undefined, charging: bat?.charging, waiting: String(s.acts.length + s.photos), place_state: s.place, place: place ?? undefined };
}
const where = () => new Promise<{ lat: number; lng: number; acc: number } | null>((ok) => {
  if (!navigator.geolocation) return ok(null);
  navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }), (e) => { if (e.code === 1) s.place = 'blocked'; ok(null); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 120000 });
});
export async function allowPlace() {
  s.place = 'on'; const p = await where();
  if ((s.place as string) === 'on') await store.put('kv', 'on', 'place'); else await store.del('kv', 'place');
  lastHello = 0; changed(); void sync(true); return !!p;
}

async function sendActs(): Promise<boolean> {
  for (;;) {
    const mine = (await store.all<Act>('acts')).filter((a) => !a.failed && a.person === s.raw?.me.id).slice(0, 20);
    if (!mine.length) return true;
    const a = await door({ do: 'push', acts: mine.map(({ n: _n, failed: _f, bad: _b, ...x }) => x) });
    if (!(await take(a))) return false;
    for (const act of mine) {
      const r = (a.acts as { id: string; ok: boolean; error?: string }[]).find((x) => x.id === act.id);
      if (r?.ok) await store.del('acts', act.n!); else await store.put('acts', { ...act, failed: r?.error ?? 'No answer' });
    }
  }
}
async function sendPhotos() {
  const waiting = new Set((await store.all<Act>('acts')).map((a) => a.id));
  for (const id of await store.keys('photos')) {
    const p = await store.get<{ id: string; blob: Blob; act: string; person: string }>('photos', id);
    if (!p || waiting.has(p.act) || p.person !== s.raw?.me.id) continue; // its form goes first
    const a = await door({ do: 'photo_put', id: p.id });
    if (a.status !== 'ok') return;
    if (a.path) { await putPhoto(a.path, p.blob); if (!(await door({ do: 'photo_done', id: p.id })).stored) continue; }
    await store.del('photos', id); s.photos--; changed();
  }
}

/** The drawings in use, one after the other in the background. */
let keeping = false;
async function keepDrawings() {
  if (keeping || !s.data) return; keeping = true;
  try {
    const have = new Set(await store.keys('files')), want = new Set(s.data.items.flatMap((i) => [drawingOf(i)?.file, i.drawings.find((g) => g.newest)?.file]).filter((x): x is string => !!x));
    for (const k of have) if (!want.has(k as string)) await store.del('files', k);
    for (const f of want) if (!have.has(f)) { const b = await getFile(f); if (b) await store.put('files', b, f); }
  } catch { /* the next round goes on */ } finally { keeping = false; }
}
export async function drawing(file: string): Promise<Blob | null> {
  const b = await store.get<Blob>('files', file); if (b) return b;
  const got = await getFile(file); if (got) await store.put('files', got, file); return got;
}

export async function signIn(person: string, pin: string): Promise<string | null> {
  const a = await door({ do: 'sign_in', person, pin });
  if (await take(a)) { s.raw = null; lastHello = Date.now(); await sync(true); return null; }
  return a.error ?? 'That did not work.';
}
export async function signOut() { try { await take(await door({ do: 'sign_out' })); } catch { /* offline: the tablet forgets the list all the same */ } s.raw = s.data = null; await store.del('kv', 'data'); s.status = 'sign_in'; changed(); }
/** A finished form. It is safe on the tablet when this returns; sending goes on by itself. */
export async function save(act: Omit<Act, 'person' | 'at'>, photos: { id: string; blob: Blob }[], draft: string) {
  await store.keep({ ...act, person: s.raw!.me.id, at: new Date().toISOString() } as Act, photos, draft);
  await reread(); changed(); void sync(true);
}
export async function drop(n: number) {
  const a = s.acts.find((x) => x.n === n); await store.del('acts', n);
  for (const id of await store.keys('photos')) if ((await store.get<{ act: string }>('photos', id))?.act === a?.id) await store.del('photos', id);
  await reread(); changed(); }
export async function retry(n: number) { const a = s.acts.find((x) => x.n === n); if (a) { await store.put('acts', { ...a, failed: undefined }); await reread(); changed(); void sync(true); } }
