// Collections released in the workspace: what the content pipeline makes of the feed. Runs without network: the feed, its
// files and R2 are played by a stub that also writes down every file it was asked for.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';

const SCRIPT = join(import.meta.dirname, 'sync-content.mjs');
const W = 'https://workspace.test';
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const image = (n) => `${W}/api/cms/image/${uuid(n)}`;
const album = (id) => `https://photos.app.goo.gl/${id}`;
const FRAMES = Array.from({ length: 31 }, (_, i) => 100 + i);

const ABOVE = ',,,,,,,,,,,,,,FINISH 1,,HANDLE COLOR,';
const HEAD = 'COLLECTION,STANDARD CODE,ROOM / ITEM,NAME,WEBSITE DESCRIPTION,WEBSITE SPECIFICATION,DIMENSION MM,,,LP 1 LINK,RM 1 LINK,IT F LINK,IT P LINK,IT DET LINK,MAT 1,MAT 1 LINK,MAT 5,MAT 5 LINK';
const row = (coll, code, id) => `${coll},${code},BEDROOM - BED,BED,Sheet text,Spec,100,200,300,${album(`${id}hero`)},,${album(`${id}front`)},,,,,,`;
const SHEET = [ABOVE, HEAD, row('DOHENY', 'DH-101', 'dh'), row('ZUMA', 'ZA-101', 'za')].join('\n');
// Pictures that are in the bucket and in the record already
const HASH = Object.fromEntries(['dhhero', 'dhfront', 'zahero', 'zafront'].map((id, i) => [id, String(i).repeat(16)]));
const record = () => ({
  updatedAt: '2026-12-22T00:00:00.000Z',
  links: Object.fromEntries(Object.entries(HASH).map(([id, hash]) => [album(id), { id: `AF1Qip${id}`, hash }])),
  assets: Object.fromEntries(Object.values(HASH).map((h) => [h, { enc: 'avif-v1', formats: ['avif', 'webp'], w: 320, h: 180, widths: [160, 320], portrait: { x: 50, auto: true, widths: [101] } }])),
  items: [],
});
const item = (code, collection, name, links, more = {}) => ({
  code, collection, room: 'bedroom', name, category: `BEDROOM - ${name.toUpperCase()}`, description: `${name} text`, specification: ['One'], size: [100.4, 200, 300],
  links, spin: null, finishes: [{ name: 'Smoked Oak', link: 'https://talastudio.net/swatches/smoked-oak.webp' }], handle: null, ...more,
});
// Zuma is released (its bed still with the picture the site has), and so is a collection the site has never seen
const FEED = {
  version: 3, stage: 'live', releases: [{ code: 'ZA', no: 1 }, { code: 'NW', no: 1 }], from_tracker: ['Doheny'], finishes: [], pages: [], posts: [], site: {},
  rooms: [
    { key: 'zuma/bedroom', collection: 'Zuma', room: 'bedroom', anchor: 'zuma', description: 'Released text', published: true, hero: album('zahero'), video: 'https://talastudio.net/motion/zuma-bedroom.mp4' },
    { key: 'new-one/bedroom', collection: 'New One', room: 'bedroom', anchor: 'new-one', description: 'Fresh', published: true, focus: 40, hero: image(1), mobile: image(4), video: image(9) },
  ],
  items: [
    item('ZA-101', 'Zuma', 'Bed', { front: album('zafront') }),
    item('NW-101', 'New One', 'Bed', { front: image(2), perspective: `https://media.talastudio.net/img/${HASH.dhfront}/320.webp`, back: image(2) }, { spin: FRAMES.map((n) => image(n).replace('/image/', '/frame/')) }),
    item('NW-102', 'New One', 'Bed', { front: image(2) }, { spin: FRAMES.slice(1).map((n) => image(n).replace('/image/', '/frame/')) }),
    { ...item('NW-201', 'New One', 'Sofa', { front: image(2) }), room: 'living' },
  ],
  keep: [image(3), album('zafront')],
};
const ENV = { CMS_URL: W, CMS_EXPORT_TOKEN: 'cms-secret', CF_ACCESS_CLIENT_ID: 'access-id', CF_ACCESS_CLIENT_SECRET: 'access-secret' };
const R2 = { R2_ACCOUNT_ID: 'test', R2_ACCESS_KEY_ID: 'test', R2_SECRET_ACCESS_KEY: 'r2-secret', R2_BUCKET: 'media', ASSET_BASE_URL: 'https://media.test' };
const STUB = `import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url);
  if (u.host === 'photos.app.goo.gl') return new Response('["AF1Qip' + u.pathname.slice(1) + '",["https://lh3.googleusercontent.com/pw/' + u.pathname.slice(1) + '",320,180');
  if (u.host === 'workspace.test') {
    const h = o.headers ?? {};
    if (h['x-cms-token'] !== 'cms-secret' || h['cf-access-client-id'] !== 'access-id' || h['cf-access-client-secret'] !== 'access-secret') return new Response('', { status: 302, headers: { location: 'https://login.test' } });
    appendFileSync('asked.txt', u.pathname + u.search + '\\n');
    if (u.pathname === '/api/cms/website-source') return new Response(readFileSync(u.search ? 'feed-preview.json' : 'feed.json'));
    const n = Number(u.pathname.slice(-12));
    return new Response(n === 9 ? readFileSync('video.mp4') : readFileSync(n >= 100 ? 'frame-' + (n - 100) + '.png' : 'photo-' + n + '.png'));
  }
  if (u.host !== 'test.r2.cloudflarestorage.com') throw new Error('no network in tests: ' + url);
  const f = join(process.cwd(), 'public', u.pathname);
  if (o.method === 'PUT') { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, o.body); appendFileSync('written.txt', u.pathname + '\\n'); return new Response(''); }
  if (!existsSync(f)) return new Response('', { status: 404 });
  return new Response(o.method === 'HEAD' ? null : readFileSync(f));
};`;
const png = (w, h, c) => sharp({ create: { width: w, height: h, channels: 3, background: { r: c, g: 90, b: 60 } } }).png().toBuffer();
const PNG = { 'photo-1.png': await png(640, 360, 10), 'photo-2.png': await png(320, 240, 20), 'photo-3.png': await png(320, 240, 30), 'photo-4.png': await png(1215, 2160, 35) };
for (let i = 0; i < 31; i++) PNG[`frame-${i}.png`] = await png(1440, 8, 40 + i);
const VIDEO = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(40)]);
const hashOf = (data, enc = '') => createHash('sha256').update(data).update(enc).digest('hex').slice(0, 16);

function site(feed = FEED, m = record()) {
  const dir = mkdtempSync(join(tmpdir(), 'cms-feed-'));
  for (const d of [['src', 'data'], ['preview'], ['public', 'media']]) mkdirSync(join(dir, ...d), { recursive: true });
  const room = (slug, name, shown) => `  { slug: '${slug}', name: '${name}', room: 'bedroom', description: 'x', published: ${shown} },`;
  writeFileSync(join(dir, 'src', 'data', 'collections.ts'), `export const collectionEntries = [\n${room('doheny', 'Doheny', true)}\n${room('zuma', 'Zuma', true)}\n];\n`);
  for (const [f, d] of Object.entries({ 'sheet.csv': SHEET, 'stub.mjs': STUB, 'video.mp4': VIDEO, 'feed.json': JSON.stringify(feed), 'feed-preview.json': JSON.stringify({ ...feed, stage: 'preview' }), ...PNG })) writeFileSync(join(dir, f), d);
  writeFileSync(join(dir, 'public', 'media', 'manifest.json'), JSON.stringify(m));
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  return dir;
}
function run(dir, env = {}) {
  for (const f of ['asked.txt', 'written.txt']) rmSync(join(dir, f), { force: true });
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(R2_|ASSET_BASE_URL|WORKERS_CI|CF_|CMS_|GIT_|NODE_TEST)/.test(k)));
  return spawnSync(process.execPath, ['--import', join(dir, 'stub.mjs'), SCRIPT], { cwd: dir, encoding: 'utf8', env: { ...clean, GIT_CEILING_DIRECTORIES: tmpdir(), SHEET_CSV: join(dir, 'sheet.csv'), ...R2, ...ENV, ...env } });
}
const lines = (dir, f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8').trim().split('\n') : []);
const content = (dir) => JSON.parse(readFileSync(join(dir, 'src', 'data', 'content.json'), 'utf8'));
const live = (dir) => readFileSync(join(dir, 'public', 'media', 'manifest.json'), 'utf8');
const by = (list, code) => list.find((x) => x.code === code);
const withSite = (fn, ...a) => () => { const dir = site(...a); try { fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); } };

test('a released collection comes from the workspace, the others stay on the sheet', withSite((dir) => {
  const r = run(dir);
  assert.equal(r.status, 0, r.stderr);
  const c = content(dir);
  assert.deepEqual(c.items.map((i) => i.code), ['DH-101', 'ZA-101', 'NW-101', 'NW-102']); // NW-201 has no room in the release
  assert.equal(by(c.items, 'DH-101').description, 'Sheet text');
  assert.equal(by(c.items, 'ZA-101').description, 'Bed text');
  assert.match(by(c.items, 'ZA-101').photos.front, new RegExp(HASH.zafront)); // the picture the site had
  assert.deepEqual(c.rooms.map((x) => [x.slug, x.description]), [['zuma', 'Released text'], ['new-one', 'Fresh']]);
  assert.deepEqual(by(c.items, 'NW-101').size, [100, 200, 300]);
  assert.equal(by(c.items, 'NW-101').finishes[0].swatch, '/swatches/smoked-oak.webp');
  assert.equal(by(c.items, 'NW-101').photos.perspective, `https://media.test/img/${HASH.dhfront}/320.webp`); // named by its place in the bucket
  assert.equal(by(c.items, 'NW-102').folder, 'new-one/bedroom/bed-nw-102'); // two items with one name stay two
  assert.deepEqual(c.motion['zuma/bedroom'], { video: '/motion/zuma-bedroom.mp4', poster: '/motion/zuma-bedroom.jpg' });
  assert.equal(c.motion['new-one/bedroom'].video, `https://media.test/video/${hashOf(VIDEO)}.mp4`);
  // only the uploaded phone picture: nothing is cut from a hero, and an old cut on record (Doheny, Zuma) is not used
  assert.deepEqual(c.portraits, { [hashOf(PNG['photo-1.png'], 'avif-v1')]: { base: `img/${hashOf(PNG['photo-4.png'], 'avif-v1')}/`, widths: [750, 1215] } });
  assert.ok(!lines(dir, 'written.txt').some((l) => /\/p\d+-\d+\./.test(l)));
}));

test('a 3D view: 31 renders in turning order, one with a missing render is left off', withSite((dir) => {
  const r = run(dir);
  const c = content(dir);
  assert.deepEqual(by(c.items, 'NW-101').spin, FRAMES.map((_, i) => hashOf(PNG[`frame-${i}.png`], 'spin-v1')));
  assert.equal(by(c.items, 'NW-102').spin, undefined);
  assert.match(r.stdout, /NW-102: its 3D view does not have 31 or 61 renders/);
  for (const w of [480, 1440]) assert.ok(existsSync(join(dir, 'public', 'media', 'img', by(c.items, 'NW-101').spin[0], `${w}.webp`)));
}));

test('files the workspace has put in the bucket are not written again, and a second run downloads nothing', withSite((dir) => {
  const h = hashOf(PNG['photo-2.png'], 'avif-v1');
  mkdirSync(join(dir, 'public', 'media', 'img', h), { recursive: true });
  for (const f of ['320.webp', '320.avif']) writeFileSync(join(dir, 'public', 'media', 'img', h, f), 'from the workspace');
  assert.equal(run(dir).status, 0);
  assert.ok(!lines(dir, 'written.txt').some((l) => l.includes(h)));
  assert.equal(readFileSync(join(dir, 'public', 'media', 'img', h, '320.webp'), 'utf8'), 'from the workspace');
  assert.equal(run(dir).status, 0);
  assert.deepEqual(lines(dir, 'asked.txt'), ['/api/cms/website-source']);
  assert.deepEqual(lines(dir, 'written.txt'), ['/media/manifest.json']);
}));

test('the public record names no workspace address, and pictures of an earlier release stay on record', withSite((dir) => {
  const m = live(dir);
  assert.equal(run(dir).status, 0);
  assert.ok(!live(dir).includes('workspace.test'));
  assert.deepEqual(JSON.parse(live(dir)).kept, { [`cms:${uuid(3)}`]: { id: 'x', hash: '9'.repeat(16) } });
  assert.ok(JSON.parse(m).assets['9'.repeat(16)] && JSON.parse(live(dir)).assets['9'.repeat(16)]);
}, FEED, (() => { const m = record(); m.links[`cms:${uuid(3)}`] = { id: 'x', hash: '9'.repeat(16) }; m.assets['9'.repeat(16)] = { ...m.assets[HASH.dhhero] }; return m; })()));

test('a feed that cannot be read, or that empties the website, stops the build and changes nothing', withSite((dir) => {
  const before = live(dir);
  for (const [env, says] of [[{ CMS_EXPORT_TOKEN: 'wrong' }, /HTTP 302/], [{ CMS_EXPORT_TOKEN: '' }, /CMS_EXPORT_TOKEN is not set/]]) {
    const r = run(dir, env);
    assert.equal(r.status, 1);
    assert.match(r.stderr, says);
  }
  const m = record();
  m.items = Array.from({ length: 20 }, (_, i) => ({ code: `XX-${i}` }));
  writeFileSync(join(dir, 'public', 'media', 'manifest.json'), JSON.stringify(m));
  assert.match(run(dir).stderr, /only 4 items, the website has 20/);
  assert.equal(live(dir), JSON.stringify(m));
  assert.notEqual(before, '');
  assert.ok(!existsSync(join(dir, 'src', 'data', 'content.json')));
}));

test('without CMS_URL nothing is asked of the workspace', withSite((dir) => {
  assert.equal(run(dir, { CMS_URL: '' }).status, 0);
  assert.deepEqual(lines(dir, 'asked.txt'), []);
  assert.deepEqual(content(dir).items.map((i) => i.code), ['DH-101', 'ZA-101']);
}));

test('the preview site: the live record is untouched, and no address of a picture is in the pages', withSite((dir) => {
  const before = live(dir);
  const r = run(dir, { CMS_STAGE: 'preview' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(live(dir), before);
  const text = readFileSync(join(dir, 'src', 'data', 'content.json'), 'utf8');
  const names = JSON.parse(readFileSync(join(dir, 'preview', 'names.json'), 'utf8'));
  for (const h of [...Object.values(HASH), ...readdirSync(join(dir, 'public', 'media', 'img')), hashOf(VIDEO)]) assert.ok(!text.includes(h), h);
  assert.ok(!text.includes('media.test'));
  const c = JSON.parse(text);
  assert.equal(c.base, '/m');
  assert.equal(names[by(c.items, 'NW-101').photos.front.split('/')[3]], hashOf(PNG['photo-2.png'], 'avif-v1'));
  assert.equal(names[by(c.items, 'NW-101').spin[0]], hashOf(PNG['frame-0.png'], 'spin-v1'));
  assert.ok(c.assets[by(c.items, 'NW-101').photos.front.split('/')[3]]);
}));
