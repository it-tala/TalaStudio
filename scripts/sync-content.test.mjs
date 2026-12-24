// What the content pipeline may write to the public record (manifest.json). Runs without network: storage is a
// temporary folder, and every album link is answered by a stub or already in the record.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const SCRIPT = join(import.meta.dirname, 'sync-content.mjs');
const album = (id) => `https://photos.app.goo.gl/${id}`;
const HEAD = 'COLLECTION,STANDARD CODE,ROOM / ITEM,NAME,WEBSITE DESCRIPTION,WEBSITE SPECIFICATION,DIMENSION MM,,,LP 1 LINK,RM 1 LINK,IT F LINK,IT P LINK,IT DET LINK,MAT 1,MAT 1 LINK,MAT 5,MAT 5 LINK';
const ABOVE = ',,,,,,,,,,,,,,FINISH 1,,HANDLE COLOR,';
const row = (coll, code, name, id) =>
  `${coll},${code},BEDROOM - ${name},${name},Text,Spec,100,200,300,${album(`${id}hero`)},,${album(`${id}front`)},,,OAK,${album(`${id}oak`)},,`;
const SHEET = [ABOVE, HEAD, row('DOHENY', 'DH-102', 'KING BED', 'dh'), row('ENCINAL', 'EN-102', 'KING BED', 'en')].join('\n');
const room = (slug, name, published) => `  { slug: '${slug}', name: '${name}', room: 'bedroom', description: 'x', published: ${published} },`;

// A record as earlier runs left it: both collections in it, every picture already stored
const HASH = Object.fromEntries(['dh', 'en'].flatMap((c, i) => ['hero', 'front', 'oak'].map((k, j) => [c + k, `${i}${j}`.repeat(8)])));
const oldRecord = () => ({
  updatedAt: '2026-12-22T00:00:00.000Z',
  links: Object.fromEntries(Object.entries(HASH).map(([id, hash]) => [album(id), { id: `AF1Qip${id}`, hash }])),
  assets: Object.fromEntries(Object.values(HASH).map((h) => [h, {
    enc: 'avif-v1', formats: ['avif', 'webp'], w: 320, h: 180, widths: [160, 320], portrait: { x: 50, auto: true, widths: [101] },
  }])),
  items: [],
});
// Answers album links, and plays R2 from the same folder the local storage uses
const R2 = { R2_ACCOUNT_ID: 'test', R2_ACCESS_KEY_ID: 'test', R2_SECRET_ACCESS_KEY: 'test', R2_BUCKET: 'media', ASSET_BASE_URL: 'https://media.test' };
const STUB = `import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url);
  if (u.host === 'photos.app.goo.gl') return new Response('["AF1Qip' + u.pathname.slice(1) + '",["https://lh3.googleusercontent.com/pw/' + u.pathname.slice(1) + '",320,180');
  if (u.host !== 'test.r2.cloudflarestorage.com') throw new Error('no network in tests: ' + url);
  const f = join(process.cwd(), 'public', u.pathname);
  if (o.method === 'PUT') { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, o.body); return new Response(''); }
  if (!existsSync(f)) return new Response('', { status: 404 });
  return new Response(o.method === 'HEAD' ? null : readFileSync(f));
};`;

function site({ branch, encinal = false, git = true }) {
  const dir = mkdtempSync(join(tmpdir(), 'sync-content-'));
  mkdirSync(join(dir, 'src', 'data'), { recursive: true });
  mkdirSync(join(dir, 'public', 'media', 'img'), { recursive: true });
  writeFileSync(join(dir, 'src', 'data', 'collections.ts'), `export const collectionEntries = [\n${room('doheny', 'Doheny', true)}\n${room('encinal', 'Encinal', encinal)}\n];\n`);
  writeFileSync(join(dir, 'sheet.csv'), SHEET);
  writeFileSync(join(dir, 'stub.mjs'), STUB);
  writeFileSync(join(dir, 'public', 'media', 'manifest.json'), JSON.stringify(oldRecord()));
  if (git) execFileSync('git', ['init', '-q', '-b', branch, dir]);
  return dir;
}
function run(dir, { env = {}, args = [] } = {}) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(R2_|ASSET_BASE_URL|WORKERS_CI|CF_PAGES|GIT_|NODE_TEST)/.test(k)));
  return spawnSync(process.execPath, ['--import', join(dir, 'stub.mjs'), SCRIPT, ...args], {
    cwd: dir, encoding: 'utf8', env: { ...clean, GIT_CEILING_DIRECTORIES: tmpdir(), SHEET_CSV: join(dir, 'sheet.csv'), ...env },
  });
}
const live = (dir) => readFileSync(join(dir, 'public', 'media', 'manifest.json'), 'utf8');
const previews = (dir) => { const d = join(dir, 'public', 'media', 'previews'); return existsSync(d) ? readdirSync(d).map((f) => readFileSync(join(d, f), 'utf8')) : []; };
const content = (dir) => JSON.parse(readFileSync(join(dir, 'src', 'data', 'content.json'), 'utf8'));
const codes = (record) => JSON.parse(record).items.map((it) => it.code);
const withSite = (opts, fn) => () => { const dir = site(opts); try { fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); } };

test('main: a collection that is not shown leaves no item, link or picture in the public record', withSite({ branch: 'main' }, (dir) => {
  const r = run(dir);
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(live(dir));
  assert.deepEqual(codes(live(dir)), ['DH-102']);
  assert.deepEqual(Object.keys(m.links).sort(), ['dhfront', 'dhhero', 'dhoak'].map(album));
  assert.deepEqual(Object.keys(m.assets).sort(), [HASH.dhhero, HASH.dhfront, HASH.dhoak].sort());
  assert.deepEqual(content(dir).items.map((it) => it.code), ['DH-102']);
  assert.match(r.stdout, /not shown on this branch: Encinal bedroom/);
}));

test('main: --prune does not delete the pictures of a collection that is not shown', withSite({ branch: 'main' }, (dir) => {
  const file = join(dir, 'public', 'media', 'img', HASH.enfront, '320.webp');
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, 'x');
  assert.equal(run(dir, { args: ['--prune'] }).status, 0);
  assert.ok(existsSync(file));
}));

test('preview on a PC: the live record is untouched and the preview has the new collection', withSite({ branch: 'encinal', encinal: true }, (dir) => {
  const before = live(dir);
  const r = run(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(live(dir), before);
  assert.equal(previews(dir).length, 1);
  assert.deepEqual(codes(previews(dir)[0]), ['DH-102', 'EN-102']);
  assert.deepEqual(content(dir).items.map((it) => it.code), ['DH-102', 'EN-102']);
}));

// Cloudflare checks out a commit without a branch, so there the branch must come from WORKERS_CI_BRANCH, not from git
test('preview on Cloudflare: the live record is untouched', withSite({ branch: 'main', encinal: true }, (dir) => {
  const before = live(dir);
  const r = run(dir, { env: { ...R2, WORKERS_CI: '1', WORKERS_CI_BRANCH: 'encinal' } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(live(dir), before);
  assert.deepEqual(codes(previews(dir)[0]), ['DH-102', 'EN-102']);
}));

test('main on Cloudflare: writes the live record', withSite({ branch: 'other' }, (dir) => {
  const r = run(dir, { env: { ...R2, WORKERS_CI: '1', WORKERS_CI_BRANCH: 'main' } });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(codes(live(dir)), ['DH-102']);
  assert.equal(previews(dir).length, 0);
}));

test('a folder without git counts as a preview', withSite({ branch: 'main', git: false }, (dir) => {
  const before = live(dir);
  assert.equal(run(dir).status, 0);
  assert.equal(live(dir), before);
  assert.equal(previews(dir).length, 1);
}));

test('a preview refuses --prune', withSite({ branch: 'encinal' }, (dir) => {
  const r = run(dir, { args: ['--prune'] });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--prune only runs for main/);
}));
