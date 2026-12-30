// The one door of the tablet: public.qc_tablet in the Talastudio Supabase project (talastudio-supabase, migration *_qc_app.sql).
// The website key is the publishable one; what counts is the key this tablet made for itself, allowed once in the workspace.
import * as store from './store';
import { practice } from './mode';
import * as trial from './practice';

const URL_ = import.meta.env.PUBLIC_TRACKER_URL as string, KEY = import.meta.env.PUBLIC_TRACKER_KEY as string;
export const configured = practice || !!(URL_ && KEY);
export class Offline extends Error {}

let key: Promise<string> | null = null;
const tabletKey = () => (key ??= (async () => {
  let k = await store.get<string>('kv', 'key');
  if (!k) { k = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join(''); await store.put('kv', k, 'key'); navigator.storage?.persist?.().catch(() => {}); }
  return k;
})());
export const forgetKey = () => { key = null; };

async function send(path: string, init: RequestInit, ms = 30000): Promise<Response> {
  try { return await fetch(URL_ + path, { ...init, headers: { apikey: KEY, ...init.headers }, signal: AbortSignal.timeout(ms), cache: 'no-store' }); } catch { throw new Offline('No internet'); }
}
export type Answer = { status: 'waiting' | 'removed' | 'unknown' | 'sign_in' | 'ok'; error?: string; code?: string; people?: { id: string; name: string }[]; [k: string]: any };
export async function door(p: Record<string, unknown>): Promise<Answer> {
  if (practice) return trial.door(p);
  const r = await send('/rest/v1/rpc/qc_tablet', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ p_key: await tabletKey(), p }) });
  const j = await r.json().catch(() => null);
  if (r.status >= 500 || r.status === 429 || !j) throw new Offline('The server does not answer');
  if (!r.ok) throw new Error(typeof j.message === 'string' ? j.message : 'That did not work.');
  return j as Answer;
}
export async function putPhoto(path: string, blob: Blob): Promise<void> {
  if (practice) return trial.putPhoto(path, blob);
  const r = await send(`/storage/v1/object/qc/${path}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob }, 120000);
  // "already there": an earlier try arrived and only its answer was lost. The database looks for the photo itself afterwards
  if (!r.ok && r.status !== 409 && !/duplicate|already exists/i.test(await r.text().catch(() => ''))) throw new Offline('The photo was not taken');
}
export async function getFile(id: string): Promise<Blob | null> {
  if (practice) return trial.getFile(id);
  const a = await door({ do: 'file', id });
  if (a.status !== 'ok' || !a.path) return null;
  const r = await send(`/storage/v1/object/authenticated/qc/${a.path}`, {}, 120000);
  return r.ok ? r.blob() : null;
}
