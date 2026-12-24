// The door of the preview site: who gets in, and which file an address stands for.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tmpdir } from 'node:os';

// names.json is only there after a preview build; a copy of the Worker next to a small one is tested
const dir = join(tmpdir(), `preview-worker-${process.pid}.mjs`);
writeFileSync(dir, readFileSync(join(import.meta.dirname, 'worker.mjs'), 'utf8').replace("import names from './names.json';", "const names = { aaaaaaaaaaaaaaaa: '1111111111111111' };"));
const { default: worker, allowed, fileOf } = await import(dir);
rmSync(dir);

const TEAM = 'team.cloudflareaccess.com', AUD = 'aud-1';
const pair = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const ours = await pair(), theirs = await pair();
const b64 = (x) => Buffer.from(x).toString('base64url');
async function token(over = {}, key = ours, head = {}) {
  const body = `${b64(JSON.stringify({ alg: 'RS256', kid: 'k1', ...head }))}.${b64(JSON.stringify({ iss: `https://${TEAM}`, aud: [AUD], exp: Date.now() / 1000 + 60, email: 'x', ...over }))}`;
  return `${body}.${b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key.privateKey, Buffer.from(body)))}`;
}
globalThis.fetch = async () => Response.json({ keys: [{ ...(await crypto.subtle.exportKey('jwk', ours.publicKey)), kid: 'k1' }] });

test('only a valid Access token for this site gets in', async () => {
  assert.equal(await allowed(await token(), TEAM, AUD), true);
  for (const [t, team, aud] of [
    [null, TEAM, AUD], ['a.b.c', TEAM, AUD], [await token({ aud: ['other'] }), TEAM, AUD], [await token({ exp: 1 }), TEAM, AUD], [await token({ iss: 'https://evil.test' }), TEAM, AUD],
    [await token({}, theirs), TEAM, AUD], [await token({}, ours, { alg: 'none' }), TEAM, AUD], [await token(), undefined, undefined],
  ]) assert.equal(await allowed(t, team, aud), false);
});

const env = {
  ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD,
  ASSETS: { fetch: async () => new Response('page') },
  PICTURES: { get: async (k, o) => (k === 'img/1111111111111111/480.webp' ? { body: 'picture', size: 7, range: o ? { offset: 2, length: 3 } : undefined, writeHttpMetadata: (h) => { h.set('content-type', 'image/webp'); h.set('cache-control', 'public, max-age=31536000'); } } : null) },
};
const ask = async (path, headers = {}) => worker.fetch(new Request(`https://preview.test${path}`, { headers }), env);

test('pages and pictures are closed without a login, and never cached or indexed in public', async () => {
  for (const p of ['/', '/m/img/aaaaaaaaaaaaaaaa/480.webp']) assert.equal((await ask(p)).status, 403);
  const inside = { 'cf-access-jwt-assertion': await token() };
  const page = await ask('/', inside);
  assert.equal(await page.text(), 'page');
  assert.match(page.headers.get('x-robots-tag'), /noindex/);
  const pic = await ask('/m/img/aaaaaaaaaaaaaaaa/480.webp', inside);
  assert.equal(await pic.text(), 'picture');
  assert.match(pic.headers.get('cache-control'), /^private/);
  const part = await ask('/m/img/aaaaaaaaaaaaaaaa/480.webp', { ...inside, range: 'bytes=2-4' });
  assert.deepEqual([part.status, part.headers.get('content-range')], [206, 'bytes 2-4/7']);
  assert.equal((await ask('/m/img/1111111111111111/480.webp', inside)).status, 404); // the real name is no way in
});

test('an address stands for one file, never for another path of the bucket', () => {
  const n = { aaaaaaaaaaaaaaaa: '1111111111111111' };
  assert.equal(fileOf('/m/video/aaaaaaaaaaaaaaaa.mp4', n), 'video/1111111111111111.mp4');
  for (const p of ['/m/manifest.json', '/m/previews/x.json', '/m/img/aaaaaaaaaaaaaaaa/../../manifest.json', '/m/img/bbbbbbbbbbbbbbbb/480.webp']) assert.equal(fileOf(p, n), null);
  assert.ok(!existsSync(dir));
});
