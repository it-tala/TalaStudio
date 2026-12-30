// Content pipeline: the WEBSITE TRACKER tab of TS LINE SHEET -> src/data/content.json + AVIF and WebP pictures in Cloudflare R2.
// Runs before every build (npm run build), so each commit that Cloudflare Pages builds reads the sheet again.
//
//   1. Reads the tab as CSV (the sheet is shared "anyone with the link"; no Google key needed).
//   2. Turns each row with a STANDARD CODE into an item: name, room, description, specification, size, finishes, links.
//   3. Opens every Google Photos album link the site uses and takes its first photo. A photo already uploaded (same
//      album, same photo) is not downloaded again; a new or changed one is converted to AVIF and WebP at several widths,
//      analysed (edge colours, card fit) and uploaded under a name made from its content (img/<hash>/<width>.avif|.webp).
//      A landing page hero (LP 1) also gets a 9:16 phone picture cut from it (img/<hash>/p<x>-<width>.*), unless the
//      sheet has the team's own phone picture for it (LP 1 MOBILE LINK, when that column exists).
//   4. Collections released in the workspace come from its feed instead of the sheet (scripts/cms-feed.mjs, off without
//      CMS_URL): rooms, items, texts and uploaded pictures, 3D views (31 renders per item) and hero videos.
//   5. Reports what changed since the last run (items, text, pictures, broken links) and writes content.json.
//
// Storage: Cloudflare R2 when R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET and ASSET_BASE_URL
// (the bucket's public address, e.g. https://media.talastudio.net) are set; else public/media for a local preview.
// On Cloudflare's build machines (Workers Builds or Pages) it refuses to run without R2, so pictures never end up in
// the deploy.
// The record of the last run (manifest.json) sits next to the pictures, so every machine and every build shares it.
//
// node scripts/sync-content.mjs              read the sheet, update pictures and content.json
// node scripts/sync-content.mjs --dry        only report what would change (nothing is uploaded or written)
// node scripts/sync-content.mjs --if-missing do nothing when content.json already exists (npm run dev)
// node scripts/sync-content.mjs --prune      also delete stored pictures no item uses any more
// SHEET_CSV=<file> reads a saved CSV instead of the live sheet.
import { execFileSync } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { edgeOf, fitOf } from '../src/lib/edge-core.mjs';
import { focusOf } from '../src/data/hero-focus.mjs';
import { STAGE, cmsHeaders, feedLink, fileUrl, readFeed } from './cms-feed.mjs';

// R2 keys from .env when run on a PC (Cloudflare Pages passes its own variables)
if (existsSync('.env') && typeof process.loadEnvFile === 'function') process.loadEnvFile('.env');

const SHEET_ID = process.env.SHEET_ID ?? '1vvQfDAKrxLSTQlbQf5lxOjKVatwMCAKuMGqARdhVai0';
const SHEET_GID = process.env.SHEET_GID ?? '2116328639'; // WEBSITE TRACKER
const OUT = join(process.cwd(), 'src', 'data', 'content.json');
const args = new Set(process.argv.slice(2));
const DRY = args.has('--dry');

// Widths stored per use: photos and room shots for cards, slides and the viewer; swatches are small
const PHOTO_WIDTHS = [480, 960, 1600, 2400];
// LP 1 fills the whole screen on the landing page: sharp on large and retina screens (3840 only when the master has it)
const HERO_WIDTHS = [960, 1600, 2400, 3200, 3840];
// The phone hero: 9:16, cut from the 16:9 master (1215 = the full height of a 3840x2160 master), never enlarged
const PORTRAIT_WIDTHS = [750, 1215];
const SWATCH_WIDTHS = [160, 480];
const DISPLAY_WIDTH = 1600; // the width a picture's src names (srcset offers the others)
// AVIF first, WebP for browsers without it (user, 13 Nov 2026). Full colour detail (4:4:4) in AVIF, 8-bit (the most
// sharp's prebuilt libvips writes); heroes at a higher quality than the rest. Every picture is turned into sRGB with
// the profile kept, all other metadata dropped.
// Changing ENCODING gives every picture a new name (the hash includes it) and the next run converts them all again;
// the pictures of the old encoding stay in R2 (for going back) until --prune.
const ENCODING = 'avif-v1';
const FORMATS = ['avif', 'webp'];
const AVIF_HERO = { quality: 80, effort: 6, chromaSubsampling: '4:4:4', bitdepth: 8 };
const AVIF_PHOTO = { quality: 68, effort: 6, chromaSubsampling: '4:4:4', bitdepth: 8 };
const WEBP = { quality: 90, smartSubsample: true, effort: 5 };
const TYPE = { avif: 'image/avif', webp: 'image/webp', mp4: 'video/mp4' };
// A 3D view: every render at two widths, WebP only, since 31 (a quarter turn) or 61 (a half turn) of them turn as one picture. The workspace converts uploads the
// same way (app/src/sync/pictures.ts in talastudio-supabase): change encoding, widths and quality in both places together.
const SPIN = { encoding: 'spin-v1', widths: [480, 1440], frames: [31, 61] };

if (args.has('--if-missing') && existsSync(OUT)) process.exit(0);

// ---------- storage: R2 (S3 API, signed with AWS SigV4) or a local folder ----------

const r2 = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'ASSET_BASE_URL'].every((k) => process.env[k]);
// Cloudflare's build machines: Workers Builds sets WORKERS_CI, Pages sets CF_PAGES
if (!r2 && (process.env.WORKERS_CI || process.env.CF_PAGES)) {
  console.error('sync-content: R2 is not set up (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, ASSET_BASE_URL).');
  console.error('Add them as build variables (Workers > talastudio > Settings > Build > Variables and secrets),');
  console.error('so the pictures go to R2 and not into the deploy. Runtime variables are not passed to the build.');
  process.exit(1);
}

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

async function r2Request(method, key, body, headers = {}) {
  const host = `${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const path = `/${process.env.R2_BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}`;
  const now = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = now.slice(0, 8);
  const payload = sha256(body ?? '');
  const all = { ...headers, host, 'x-amz-content-sha256': payload, 'x-amz-date': now };
  const names = Object.keys(all).map((h) => h.toLowerCase()).sort();
  const lower = Object.fromEntries(Object.entries(all).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));
  const canonical = [method, path, '', ...names.map((h) => `${h}:${lower[h]}`), '', names.join(';'), payload].join('\n');
  const scope = `${day}/auto/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', now, scope, sha256(canonical)].join('\n');
  let k = hmac(`AWS4${process.env.R2_SECRET_ACCESS_KEY}`, day);
  for (const part of ['auto', 's3', 'aws4_request']) k = hmac(k, part);
  const auth = `AWS4-HMAC-SHA256 Credential=${process.env.R2_ACCESS_KEY_ID}/${scope}, SignedHeaders=${names.join(';')}, Signature=${hmac(k, toSign).toString('hex')}`;
  const { host: _, ...send } = all;
  return fetch(`https://${host}${path}`, { method, body, headers: { ...send, Authorization: auth } });
}

const LOCAL = join(process.cwd(), 'public', 'media');
const store = r2
  ? {
      base: process.env.ASSET_BASE_URL.replace(/\/$/, ''),
      async get(key) {
        const r = await r2Request('GET', key);
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`R2 GET ${key}: ${r.status} ${await r.text()}`);
        return Buffer.from(await r.arrayBuffer());
      },
      async put(key, data, type, cache) {
        const r = await r2Request('PUT', key, data, { 'content-type': type, 'cache-control': cache });
        if (!r.ok) throw new Error(`R2 PUT ${key}: ${r.status} ${await r.text()}`);
      },
      async has(key) { return (await r2Request('HEAD', key)).ok; },
      async del(key) { await r2Request('DELETE', key); },
    }
  : {
      base: '/media',
      async get(key) { const f = join(LOCAL, key); return existsSync(f) ? readFileSync(f) : null; },
      async put(key, data) { const f = join(LOCAL, key); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, data); },
      async has(key) { return existsSync(join(LOCAL, key)); },
      async del(key) { rmSync(join(LOCAL, key), { force: true }); },
    };
const IMMUTABLE = 'public, max-age=31536000, immutable';

// ---------- helpers ----------

async function fetchRetry(url, opts = {}, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(60_000), headers: { 'user-agent': 'Mozilla/5.0 (TalaStudio content sync)', ...opts.headers } });
      if (r.status >= 500 && i < tries) throw new Error(`HTTP ${r.status}`);
      return r;
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((ok) => setTimeout(ok, 1000 * i));
    }
  }
}

// A whole file (an original photo, often 10–20 MB): the download and the reading of its body are tried again together,
// with more time, since the machine is busy encoding meanwhile (one slow download ended a whole run, 13 Nov 2026)
async function download(url, tries = 4, headers = {}) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(180_000), headers: { 'user-agent': 'Mozilla/5.0 (TalaStudio content sync)', ...headers } });
      if (!r.ok) { if (r.status >= 500 && i < tries) throw new Error(`HTTP ${r.status}`); return { status: r.status }; }
      return { status: r.status, body: Buffer.from(await r.arrayBuffer()) };
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((ok) => setTimeout(ok, 2000 * i));
    }
  }
}

// Runs fn over items, at most n at a time
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

// RFC 4180 CSV (quoted fields may hold commas, quotes and line breaks)
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const clean = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// Spelling in the sheet that should not reach the site
const FIXES = { COFFE: 'COFFEE', COFFEETABLE: 'COFFEE TABLE', DINNING: 'DINING', PALASIDES: 'PALISADES', CALABASUS: 'CALABASAS' };
const fix = (s) => clean(s).toUpperCase().split(' ').map((w) => FIXES[w] ?? w).join(' ');
const SMALL = new Set(['with', 'and', 'of', 'in']);
const title = (s) => fix(s).toLowerCase().split(' ').map((w, i) =>
  w === 'tv' ? 'TV' : i > 0 && SMALL.has(w) ? w : w.replace(/(^|[-/])([a-z])/g, (_, a, b) => a + b.toUpperCase())).join(' ');
const roomOf = (s) => {
  const r = fix(s).split(' - ')[0].replace(/\s/g, '');
  return /^BED/.test(r) ? 'bedroom' : /^LIVING/.test(r) ? 'living' : /^DINING/.test(r) ? 'dining' : 'other';
};
const mm = (v) => { const n = Number(String(v).replace(/[^\d.]/g, '')); return n > 0 ? Math.round(n) : null; };
const link = (v) => { const s = clean(v); return /^https?:\/\//.test(s) ? s : null; };

// ---------- 1. the sheet ----------

async function readSheet() {
  if (process.env.SHEET_CSV) return readFileSync(process.env.SHEET_CSV, 'utf8');
  const r = await fetchRetry(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${SHEET_GID}`);
  if (!r.ok) throw new Error(`Sheet export: HTTP ${r.status}. Is the sheet still shared as "anyone with the link"?`);
  return r.text();
}

function sheetItems(rows) {
  const hi = rows.findIndex((r) => r.some((c) => clean(c).toUpperCase() === 'STANDARD CODE'));
  if (hi < 0) throw new Error('No header row with STANDARD CODE in the WEBSITE TRACKER tab.');
  const head = rows[hi].map((c) => clean(c).toUpperCase());
  const above = (rows[hi - 1] ?? []).map((c) => clean(c).toUpperCase());
  const col = (name) => {
    const i = head.indexOf(name);
    if (i < 0) throw new Error(`Column "${name}" is missing from the WEBSITE TRACKER tab.`);
    return i;
  };
  const C = {
    collection: col('COLLECTION'), code: col('STANDARD CODE'), category: col('ROOM / ITEM'), name: col('NAME'),
    description: col('WEBSITE DESCRIPTION'), specification: col('WEBSITE SPECIFICATION'), mm: col('DIMENSION MM'),
    hero: col('LP 1 LINK'), mobile: head.indexOf('LP 1 MOBILE LINK'), room: col('RM 1 LINK'), front: col('IT F LINK'), perspective: col('IT P LINK'), detail: col('IT DET LINK'),
  };
  // FINISH 1–4 and HANDLE COLOR head two columns each in the row above: the name, then its album link
  const finishCols = above.flatMap((c, i) => (/^FINISH \d/.test(c) ? [i] : []));
  const handleCol = above.findIndex((c) => c.startsWith('HANDLE'));

  const items = [];
  const problems = [];
  rows.slice(hi + 1).forEach((r, k) => {
    const row = hi + 2 + k; // 1-based sheet row
    const code = clean(r[C.code]).replace(/\s+/g, '');
    const rawName = clean(r[C.name]);
    if (!code || !rawName || !/^[A-Z]{2}-\d+/.test(code)) return;
    // LP 1 MOBILE LINK (optional column): the team's own phone picture for the hero, kept apart from the photo links
    const mobile = C.mobile >= 0 ? link(r[C.mobile]) : null;
    const links = { hero: link(r[C.hero]), room: link(r[C.room]), front: link(r[C.front]), perspective: link(r[C.perspective]), detail: link(r[C.detail]) };
    if (!links.front && !links.perspective && !links.detail) { problems.push(`row ${row} ${code} ${rawName}: no product photo link, left off`); return; }
    const collection = title(r[C.collection]);
    const room = roomOf(r[C.category]);
    const name = title(rawName);
    const [w, d, h] = [mm(r[C.mm]), mm(r[C.mm + 1]), mm(r[C.mm + 2])];
    const finish = (i) => (clean(r[i]) ? { name: title(r[i]), link: link(r[i + 1]) } : null);
    items.push({
      row, code, collection, room, name,
      category: fix(r[C.category]).split(' - ').map((p) => title(p.replace(/^(LIVING|DINING)\s*ROOM$/, '$1'))).join(' – '),
      folder: `${slug(collection)}/${room}/${slug(name)}`,
      description: clean(r[C.description]) || null,
      specification: (r[C.specification] ?? '').split('\n').map(clean).filter(Boolean),
      size: w && d && h ? [w, d, h] : null,
      finishes: finishCols.map(finish).filter(Boolean),
      handle: handleCol >= 0 ? finish(handleCol) : null,
      links, mobile,
    });
  });
  // Two rows that would become the same item: the later one is left off
  const seen = new Map();
  const unique = items.filter((it) => {
    const k = it.folder;
    if (seen.has(k)) { problems.push(`row ${it.row} ${it.code}: same collection, room and name as row ${seen.get(k)}, left off`); return false; }
    seen.set(k, it.row);
    return true;
  });
  return { items: unique, problems };
}

// The rooms and items of the released collections, in the same form as the sheet's
function feedContent(feed) {
  const rooms = feed.rooms.map((r) => ({
    slug: r.anchor, name: r.collection, room: r.room, description: r.description ?? null, focus: typeof r.focus === 'number' ? r.focus : null,
    hero: feedLink(r.hero), mobile: feedLink(r.mobile), video: feedLink(r.video),
  }));
  for (const r of rooms) if (!/^[a-z0-9-]+$/.test(r.slug ?? '') || !r.name) throw new Error(`workspace feed: a room without a name or address (${r.name ?? '?'} ${r.room})`);
  const names = new Set();
  const finish = (f) => (f?.name ? { name: f.name, link: feedLink(f.link) } : null);
  const items = feed.items.map((i) => {
    let folder = `${slug(i.collection)}/${i.room}/${slug(i.name)}`;
    if (names.has(folder)) folder += `-${slug(i.code)}`;
    names.add(folder);
    const l = i.links ?? {};
    return {
      code: i.code, collection: i.collection, room: i.room, name: i.name, folder,
      category: fix(i.category).split(' - ').map((p) => title(p.replace(/^(LIVING|DINING)\s*ROOM$/, '$1'))).join(' – '),
      description: i.description || null, specification: i.specification ?? [],
      size: Array.isArray(i.size) && i.size.length === 3 ? i.size.map(Math.round) : null,
      finishes: (i.finishes ?? []).map(finish).filter(Boolean), handle: finish(i.handle),
      links: { hero: null, room: feedLink(l.room), front: feedLink(l.front), perspective: feedLink(l.perspective), detail: feedLink(l.detail), back: feedLink(l.back) },
      mobile: null, spin: (i.spin ?? []).map(feedLink),
    };
  });
  // A release holds only rooms and items that are shown; an item without its room would have nowhere to go
  const has = new Set(rooms.map((r) => `${r.name}/${r.room}`));
  return { rooms, items: items.filter((i) => has.has(`${i.collection}/${i.room}`)) };
}

// The widths to store for a picture W pixels wide: those below W, and W itself in place of any wider one (never enlarged)
const wanted = (widths, W) => [...new Set(widths.map((w) => Math.min(w, W)))].sort((a, b) => a - b);

// ---------- 2. Google Photos albums ----------

// A Google Drive file link (drive.google.com/file/d/<id>/view, or ...?id=<id>) in place of an album (Silver Lake, 4 Dec
// 2026). The build signs in nowhere, so the file must be shared "Anyone with the link". It is fetched from
// lh3.googleusercontent.com/d/<id>=d: the original bytes, served as application/octet-stream without a sign-in (the
// drive.usercontent download address redirects across hosts). A HEAD gives the file size, which goes into the stored
// id, so an unchanged file is only checked and a new version is downloaded again (that host's ETag is always "v1").
const driveId = (l) => (/^https:\/\/(drive|docs)\.google\.com\//.test(l) && (l.match(/\/d\/([\w-]{20,})/) ?? l.match(/[?&]id=([\w-]{20,})/))?.[1]) || null;
async function drivePhoto(id) {
  const dl = `https://lh3.googleusercontent.com/d/${id}=d`;
  const r = await fetchRetry(dl, { method: 'HEAD', redirect: 'follow' });
  if (!r.ok) throw new Error(`Drive HTTP ${r.status}: is the file shared as "Anyone with the link"?`);
  if ((r.headers.get('content-type') ?? '').startsWith('text/html')) throw new Error('Drive file not shared as "Anyone with the link"');
  return { id: `drive:${id}:${r.headers.get('content-length') ?? ''}`, dl };
}

// The first photo of a shared album: its id, a download address and its size
async function firstPhoto(albumLink) {
  if (albumLink.startsWith('cms:')) return { id: albumLink, dl: fileUrl(albumLink), headers: cmsHeaders() };
  const drive = driveId(albumLink);
  if (drive) return drivePhoto(drive);
  const r = await fetchRetry(albumLink, { redirect: 'follow' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const html = await r.text();
  const m = html.match(/\["(AF1Qip[\w-]+)",\["(https:\/\/lh3\.googleusercontent\.com\/pw\/[\w-]+)",(\d+),(\d+)/);
  if (!m) throw new Error('no photo in the album');
  return { id: m[1], url: m[2], w: +m[3], h: +m[4] };
}

// ---------- run ----------

const t0 = Date.now();
// The live site's record is manifest.json; the workspace reads it as "what is on the website". A branch build (preview)
// keeps its own record, under a name that cannot be guessed (made with the R2 secret), so a collection still in preview
// never shows in the public manifest.json and never counts as live. Its first run starts from the live record.
// On a PC the branch comes from git. A branch that cannot be read counts as a preview, so it can never overwrite the live record.
function currentBranch() {
  if (process.env.WORKERS_CI) return process.env.WORKERS_CI_BRANCH ?? '';
  if (process.env.CF_PAGES) return process.env.CF_PAGES_BRANCH ?? '';
  try {
    return execFileSync('git', ['symbolic-ref', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return ''; } // no git, or no branch checked out
}
const BRANCH = currentBranch();
const LIVE = BRANCH === 'main' && STAGE === 'live';
if (!LIVE && args.has('--prune')) { console.error('sync-content: --prune only runs for main (a preview would delete pictures the live site uses).'); process.exit(1); }
const MANIFEST = LIVE ? 'manifest.json' : `previews/${hmac(process.env.R2_SECRET_ACCESS_KEY ?? 'local', `manifest:${STAGE === 'preview' ? 'the preview site' : BRANCH}`).toString('hex').slice(0, 32)}.json`;
const readManifest = async (key) => JSON.parse((await store.get(key))?.toString('utf8') ?? 'null');
const prevManifest = (await readManifest(MANIFEST)) ?? (LIVE ? null : await readManifest('manifest.json')) ?? { links: {}, assets: {}, items: [] };
// The collection rooms the site shows (published: true in src/data/collections.ts). Rows of any other room are left out
// before their links are read, so an unreleased collection leaves no item, album link or picture in the record.
const shownRooms = new Set([...readFileSync(join(process.cwd(), 'src', 'data', 'collections.ts'), 'utf8')
  .matchAll(/^\s*\{ slug: '[^']+', name: '([^']+)', room: '(\w+)',.*\bpublished: true\b/gm)].map((m) => `${slug(m[1])}/${m[2]}`));
if (!shownRooms.size) throw new Error('No published collection room found in src/data/collections.ts.');
const isShown = (it) => shownRooms.has(`${slug(it.collection)}/${it.room}`);
// The workspace feed: a released collection replaces all of its rows in the sheet
const feed = await readFeed(fetchRetry).catch((e) => { console.error(`sync-content: ${e.message}. Nothing was changed.`); process.exit(1); });
const cms = feed ? feedContent(feed) : { rooms: [], items: [] };
const released = new Set(cms.rooms.map((r) => slug(r.name)));
const { items: allRows, problems } = sheetItems(parseCsv(await readSheet()));
const sheetRows = allRows.filter((it) => !released.has(slug(it.collection)));
const items = [...sheetRows.filter(isShown), ...cms.items];
const hiddenRows = sheetRows.filter((it) => !isShown(it));
// A live build that would drop most of the website is a fault in a source, not a decision
if (LIVE && items.length < (prevManifest.items ?? []).length / 2 && !process.env.ALLOW_FEWER_ITEMS) {
  console.error(`sync-content: only ${items.length} items, the website has ${prevManifest.items.length}. Nothing was changed. If this is right, build once with ALLOW_FEWER_ITEMS=1.`);
  process.exit(1);
}

// Every album the site uses, with the widths it needs
const uses = new Map(); // link -> Set of widths
const need = (l, widths) => { if (!l || l.startsWith('/') || l.startsWith('r2:')) return; const s = uses.get(l) ?? new Set(); widths.forEach((w) => s.add(w)); uses.set(l, s); };
// The landing page heroes: link -> its collection room (the first LP 1 LINK of each room, as `heroes` below), and the
// team's phone picture for it, if any. Hero and phone pictures are stored at the higher AVIF quality.
const heroRoom = new Map();
const heroMobile = new Map();
const heroQuality = new Set();
for (const it of items) {
  Object.values(it.links).forEach((l) => need(l, PHOTO_WIDTHS));
  need(it.links.hero, HERO_WIDTHS);
  [...it.finishes, it.handle].forEach((f) => need(f?.link, SWATCH_WIDTHS));
  const k = `${slug(it.collection)}/${it.room}`;
  if (it.links.hero && ![...heroRoom.values()].includes(k)) {
    heroRoom.set(it.links.hero, k);
    heroQuality.add(it.links.hero);
    if (it.mobile) { heroMobile.set(it.links.hero, it.mobile); need(it.mobile, PORTRAIT_WIDTHS); heroQuality.add(it.mobile); }
  }
}
const roomFocus = new Map(); // where the workspace puts the middle of the phone picture
for (const r of cms.rooms) {
  const k = `${slug(r.name)}/${r.room}`;
  if (r.focus !== null) roomFocus.set(k, r.focus);
  if (!r.hero) continue;
  need(r.hero, HERO_WIDTHS);
  heroRoom.set(r.hero, k);
  heroQuality.add(r.hero);
  if (r.mobile) { heroMobile.set(r.hero, r.mobile); need(r.mobile, PORTRAIT_WIDTHS); heroQuality.add(r.mobile); }
}
const portraitOf = (key) => roomFocus.get(key) ?? focusOf(key).portrait;

// The middle of the 9:16 phone picture, in % of the master's width: set in hero-focus.mjs, else where sharp's attention
// crop puts it (worked out on a small copy)
async function portraitX(original, meta, key) {
  const set = portraitOf(key);
  if (typeof set === 'number') return { x: set, auto: false };
  const h = 450;
  const scaled = await sharp(original).rotate().resize({ height: h }).toBuffer();
  const { info } = await sharp(scaled).resize({ width: Math.round(h * 9 / 16), height: h, fit: 'cover', position: sharp.strategy.attention }).toBuffer({ resolveWithObject: true });
  const sw = Math.round(meta.width * h / meta.height);
  return { x: Math.round(((info.attentionX ?? sw / 2) / sw) * 100), auto: true };
}
// The 9:16 cut of the master around x (% of its width): a sharp pipeline, and the cut's width
function portraitCut(original, meta, x) {
  const cw = Math.min(meta.width, Math.round(meta.height * 9 / 16));
  const ch = Math.min(meta.height, Math.round(cw * 16 / 9));
  const left = Math.max(0, Math.min(meta.width - cw, Math.round(meta.width * x / 100 - cw / 2)));
  const top = Math.round((meta.height - ch) / 2);
  return { cw, cut: () => sharp(original).rotate().extract({ left, top, width: cw, height: ch }) };
}
// One width in every format: sRGB with its profile, nothing else kept. A file already in storage is left as it is
// (the names come from the content, so it is the same picture): a run that stopped half way picks up where it was.
const sizes = []; // [key, bytes] of every file written this run, for the report
let found = 0;    // files a stopped run had written already
async function encodeAll(img, keyOf, w, hero) {
  for (const f of FORMATS) {
    if (await store.has(keyOf(f))) { found++; continue; }
    const out = img().resize({ width: w, withoutEnlargement: true }).withIccProfile('srgb');
    const buf = await (f === 'avif' ? out.avif(hero ? AVIF_HERO : AVIF_PHOTO) : out.webp(WEBP)).toBuffer();
    await store.put(keyOf(f), buf, TYPE[f], IMMUTABLE);
    sizes.push([keyOf(f), buf.length]);
  }
}

// What earlier runs know about a link: used by the last run, or by an earlier release that can be put back
const lastOf = (l) => prevManifest.links[l] ?? prevManifest.kept?.[l];
const links = {};          // link -> { id, hash } for this run
const assets = { ...prevManifest.assets };
const changes = { downloaded: [], broken: [], kept: [] };

await pool([...uses.keys()], 6, async (l) => {
  const before = lastOf(l);
  let photo;
  try { photo = await firstPhoto(l); } catch (e) {
    // Broken or empty album: the picture it had stays
    changes.broken.push(`${l} (${e.message})${before ? ', keeps its last picture' : ''}`);
    if (before) links[l] = before;
    return;
  }
  const widths = [...uses.get(l)].sort((a, b) => a - b);
  // A hero without the team's phone picture gets one cut from it: is the stored cut the one wanted now?
  const cutKey = heroRoom.has(l) && !heroMobile.has(l) ? heroRoom.get(l) : null;
  const setX = cutKey ? portraitOf(cutKey) : undefined;
  const cutOk = (a) => !cutKey || !!a?.portrait && (typeof setX === 'number' ? a.portrait.x === setX && !a.portrait.auto : a.portrait.auto);
  // Same photo as last time, stored in the current encoding at every width it needs now: nothing to download
  const old = before && before.id === photo.id && assets[before.hash]?.enc === ENCODING && assets[before.hash];
  if (old && wanted(widths, old.w).every((w) => old.widths.includes(w)) && cutOk(old)) {
    links[l] = before;
    return;
  }
  // A picture that fails (download, convert, upload) keeps its last one and the run goes on with the others
  try { await convert(l, photo, widths, cutKey, cutOk); } catch (e) {
    changes.broken.push(`${l} (${e.name === 'TimeoutError' ? 'download timed out' : e.message})${before ? ', keeps its last picture' : ''}`);
    if (before) links[l] = before;
  }
});

async function convert(l, photo, widths, cutKey, cutOk) {
  const before = lastOf(l);
  const r = await download(photo.dl ?? `${photo.url}=d`, 4, photo.headers); // a Drive file, or the album photo at its original size
  if (!r.body) { changes.broken.push(`${l} (download HTTP ${r.status})`); if (before) links[l] = before; return; }
  const original = r.body;
  const hash = createHash('sha256').update(original).update(ENCODING).digest('hex').slice(0, 16);
  const meta = await sharp(original).metadata();
  const fit = wanted(widths, meta.width);
  const have = assets[hash]?.widths ?? [];
  const todo = fit.filter((w) => !have.includes(w));
  const hero = heroQuality.has(l);
  if (!DRY) for (const w of todo) await encodeAll(() => sharp(original).rotate(), (f) => `img/${hash}/${w}.${f}`, w, hero);
  // The phone cut: kept when the same cut is stored already, else made (under new names; an older cut stays)
  let portrait = assets[hash]?.portrait ?? null;
  if (cutKey && !cutOk(assets[hash])) {
    const { x, auto } = await portraitX(original, meta, cutKey);
    const { cw, cut } = portraitCut(original, meta, x);
    const pw = wanted(PORTRAIT_WIDTHS, cw);
    if (!DRY) for (const w of pw) await encodeAll(cut, (f) => `img/${hash}/p${x}-${w}.${f}`, w, true);
    portrait = { x, auto, widths: pw };
  }
  const edge = await edgeOf(original).catch(() => null);
  assets[hash] = {
    enc: ENCODING, formats: FORMATS, w: meta.width, h: meta.height, widths: [...new Set([...have, ...fit])].sort((a, b) => a - b),
    ...(portrait && { portrait }),
    ratio: +(meta.width / meta.height).toFixed(4),
    edge: edge ? { x: edge.x, y: edge.y } : null,
    fit: await fitOf(original).catch(() => null),
  };
  links[l] = { id: photo.id, hash };
  changes.downloaded.push(`${l} -> ${hash} (${meta.width}x${meta.height} ${meta.format}${todo.length ? `, ${todo.length} width(s) in ${FORMATS.join(' + ')}` : ''}${cutKey ? `, phone cut ${cutKey} at x ${portrait.x}%${portrait.auto ? ' (auto)' : ''}` : ''})`);
}

// Pictures the feed names by their place in the bucket: the copies there are used as they are, never converted again
for (const l of [...cms.items.flatMap((it) => [...Object.values(it.links), ...it.finishes.map((f) => f.link), it.handle?.link]), ...cms.rooms.flatMap((r) => [r.hero, r.mobile])]) {
  if (!l?.startsWith('r2:') || links[l]) continue;
  const hash = l.slice(3);
  if (assets[hash]) links[l] = { id: l, hash };
  else changes.broken.push(`${l} (not in the record of the bucket)`);
}

// ---------- 3D views and hero videos of released collections ----------

// The workspace has converted most renders already; a render is downloaded once to learn its name (made from its content),
// and only converted when its files are not there. The record keeps the names, so the next run downloads nothing.
// A set is shown whole or not at all. Sets that do not fit in the time of this build wait for the next one.
const frames = { ...prevManifest.frames }; // frame:<id> -> hash
const spinOf = new Map();                  // item code -> hashes, in turning order
const spinEnd = Date.now() + Number(process.env.SPIN_MINUTES ?? 8) * 60_000;
async function frameHash(l) {
  if (frames[l]) return frames[l];
  const r = await download(fileUrl(l), 4, cmsHeaders());
  if (!r.body) throw new Error(`download HTTP ${r.status}`);
  const hash = createHash('sha256').update(r.body).update(SPIN.encoding).digest('hex').slice(0, 16);
  const { width, height, orientation = 1 } = await sharp(r.body).metadata();
  if (wanted(SPIN.widths, orientation >= 5 ? height : width).length !== SPIN.widths.length) throw new Error(`a render is narrower than ${SPIN.widths.at(-1)} px`);
  for (const w of SPIN.widths) {
    const key = `img/${hash}/${w}.webp`;
    if (DRY || await store.has(key)) continue;
    const buf = await sharp(r.body).rotate().resize({ width: w, withoutEnlargement: true }).withIccProfile('srgb').webp(WEBP).toBuffer();
    await store.put(key, buf, TYPE.webp, IMMUTABLE);
    sizes.push([key, buf.length]);
  }
  return (frames[l] = hash);
}
for (const it of cms.items) {
  if (!it.spin.length) continue;
  if (!SPIN.frames.includes(it.spin.length) || it.spin.some((l) => !l?.startsWith('frame:'))) { problems.push(`${it.code}: its 3D view does not have ${SPIN.frames.join(' or ')} renders, left off`); continue; }
  if (it.spin.some((l) => !frames[l]) && Date.now() > spinEnd) { problems.push(`${it.code}: its 3D view waits for the next build (time)`); continue; }
  try { spinOf.set(it.code, await pool(it.spin, 6, frameHash)); } catch (e) { problems.push(`${it.code}: 3D view left off (${e.message})`); }
}

// A hero video goes to the bucket as it is. One that is part of this site (/motion/…) is used from there, with its poster.
const videos = { ...prevManifest.videos }; // cms:<id> -> hash
const motion = {};                         // collection room -> { video, poster }
for (const r of cms.rooms) {
  const k = `${slug(r.name)}/${r.room}`;
  motion[k] = null; // a released room shows the video of its release, or none
  if (!r.video) continue;
  if (r.video.startsWith('/motion/')) { motion[k] = { video: r.video, poster: r.video.replace(/\.mp4$/, '.jpg') }; continue; }
  try {
    if (!r.video.startsWith('cms:')) throw new Error('not a file of the workspace');
    if (!videos[r.video]) {
      const f = await download(fileUrl(r.video), 4, cmsHeaders());
      if (!f.body) throw new Error(`download HTTP ${f.status}`);
      if (f.body.toString('latin1', 4, 8) !== 'ftyp') throw new Error('not an MP4');
      const hash = createHash('sha256').update(f.body).digest('hex').slice(0, 16);
      if (!DRY && !await store.has(`video/${hash}.mp4`)) await store.put(`video/${hash}.mp4`, f.body, TYPE.mp4, IMMUTABLE);
      videos[r.video] = hash;
    }
    motion[k] = { video: `${store.base}/video/${videos[r.video]}.mp4`, poster: null };
  } catch (e) { changes.broken.push(`${k} hero video (${e.message})`); }
}

// The address a page uses for a picture: its display width, or its widest when smaller
const srcOf = (l) => {
  const h = l && links[l]?.hash;
  const a = h && assets[h];
  if (!a) return null;
  const w = a.widths.find((x) => x >= DISPLAY_WIDTH) ?? a.widths[a.widths.length - 1];
  return `${store.base}/img/${h}/${w}.webp`;
};
const swatchOf = (l) => {
  if (l?.startsWith('/')) return l; // a swatch of this site
  const h = l && links[l]?.hash;
  const a = h && assets[h];
  return a ? `${store.base}/img/${h}/${a.widths.find((x) => x >= 480) ?? a.widths[a.widths.length - 1]}.webp` : null;
};

const outItems = items.map((it) => ({
  code: it.code, collection: it.collection, room: it.room, category: it.category, name: it.name, folder: it.folder,
  description: it.description, specification: it.specification, size: it.size,
  finishes: it.finishes.map((f) => ({ name: f.name, swatch: swatchOf(f.link) })),
  handle: it.handle ? { name: it.handle.name, swatch: swatchOf(it.handle.link) } : null,
  photos: { room: srcOf(it.links.room), front: srcOf(it.links.front), perspective: srcOf(it.links.perspective), detail: srcOf(it.links.detail), ...(it.links.back && { back: srcOf(it.links.back) }) },
  ...(spinOf.has(it.code) && { spin: spinOf.get(it.code) }),
}));
// A collection room's hero: the first LP 1 LINK among its rows (the bed for a bedroom, the sofa for a living room)
const heroes = {};
// Each hero's phone picture, by the hero's hash: where its files are (base + width + .avif|.webp) and their widths.
// The team's own (LP 1 MOBILE LINK) when the sheet has one, else the cut made above.
const portraits = {};
for (const { k, hero, mobile } of [...cms.rooms.map((r) => ({ k: `${slug(r.name)}/${r.room}`, hero: r.hero, mobile: r.mobile })),
  ...items.map((it) => ({ k: `${slug(it.collection)}/${it.room}`, hero: it.links.hero, mobile: it.mobile }))]) {
  if (!heroes[k] && srcOf(hero)) {
    heroes[k] = srcOf(hero);
    const h = links[hero].hash;
    const mh = mobile && links[mobile]?.hash;
    if (mh && assets[mh]) portraits[h] = { base: `img/${mh}/`, widths: assets[mh].widths, team: true };
    else if (assets[h]?.portrait) portraits[h] = { base: `img/${h}/p${assets[h].portrait.x}-`, widths: assets[h].portrait.widths };
  }
}

// ---------- 3. what changed ----------

const prevByCode = new Map((prevManifest.items ?? []).map((it) => [it.code, it]));
const report = [];
for (const it of outItems) {
  const p = prevByCode.get(it.code);
  if (!p) { report.push(`+ ${it.code} ${it.collection} ${it.name}`); continue; }
  const diff = ['name', 'room', 'description', 'specification', 'size', 'finishes', 'handle', 'photos', 'spin']
    .filter((k) => JSON.stringify(p[k]) !== JSON.stringify(it[k]));
  if (diff.length) report.push(`~ ${it.code} ${it.collection} ${it.name}: ${diff.join(', ')}`);
  prevByCode.delete(it.code);
}
for (const p of prevByCode.values()) report.push(`- ${p.code} ${p.collection} ${p.name}`);

// Pictures no item uses any more
const used = new Set(Object.values(links).map((x) => x.hash));
// Pictures only rooms that are not shown use (recorded by runs before 23 Dec 2026, or a room switched off): out of the
// record, but never deleted by --prune, since a preview may be using them
for (const it of hiddenRows) {
  for (const l of [...Object.values(it.links), it.mobile, ...it.finishes.map((f) => f.link), it.handle?.link]) {
    const h = l && prevManifest.links[l]?.hash;
    if (h && !used.has(h)) delete assets[h];
  }
}
// Pictures of the last releases stay too (feed.keep), so an earlier release can be put back without converting again
const kept = Object.fromEntries((feed?.keep ?? []).map(feedLink).filter((l) => l && !links[l] && lastOf(l)).map((l) => [l, lastOf(l)]));
const feedFiles = new Set([...(feed?.keep ?? []).map(feedLink), ...cms.items.flatMap((it) => it.spin), ...cms.rooms.map((r) => r.video)]);
const stillKnown = (o) => Object.fromEntries(Object.entries(o).filter(([l]) => feedFiles.has(l)));
const keptHashes = new Set(Object.values(kept).map((x) => x.hash));
const unused = Object.keys(assets).filter((h) => !used.has(h) && !keptHashes.has(h));

console.log(`sync-content: ${items.length} items, ${uses.size} albums, storage ${r2 ? `R2 (${store.base})` : 'public/media (local)'}${DRY ? ', dry run' : ''}`);
console.log(`  record: ${LIVE ? 'live (manifest.json)' : `preview of ${STAGE === 'preview' ? 'the workspace' : BRANCH || 'an unknown branch'}`}`);
if (feed) console.log(`  from the workspace: ${released.size ? `${[...new Set(cms.rooms.map((r) => r.name))].join(', ')} (${cms.items.length} items, ${spinOf.size} 3D views)` : 'nothing released yet'}`);
if (hiddenRows.length) console.log(`  not shown on this branch: ${[...new Set(hiddenRows.map((it) => `${it.collection} ${it.room}`))].join(', ')} (${hiddenRows.length} rows)`);
for (const line of report) console.log(`  ${line}`);
if (!report.length) console.log('  no item changed');
if (changes.downloaded.length) console.log(`  ${changes.downloaded.length} picture(s) new or changed`);
for (const d of changes.downloaded) console.log(`    ${d}`);
for (const b of changes.broken) console.log(`  ! broken link: ${b}`);
for (const p of problems) console.log(`  ! ${p}`);
if (sizes.length) {
  const total = (ext) => sizes.filter(([k]) => k.endsWith(ext)).reduce((n, [, b]) => n + b, 0);
  console.log(`  written: ${sizes.length} files${found ? ` (${found} more were there from a stopped run)` : ''}, AVIF ${(total('.avif') / 1e6).toFixed(1)} MB, WebP ${(total('.webp') / 1e6).toFixed(1)} MB`);
  if (process.env.SYNC_SIZES) writeFileSync(process.env.SYNC_SIZES, JSON.stringify(sizes));
}
if (unused.length) console.log(`  ${unused.length} stored picture(s) no longer used${args.has('--prune') ? ', deleting' : ' (--prune deletes them)'}`);

if (DRY) process.exit(0);

if (args.has('--prune')) {
  for (const h of unused) {
    const a = assets[h];
    for (const f of a.formats ?? ['webp']) {
      for (const w of a.widths) await store.del(`img/${h}/${w}.${f}`);
      for (const w of a.portrait?.widths ?? []) await store.del(`img/${h}/p${a.portrait.x}-${w}.${f}`);
    }
    delete assets[h];
  }
}

const manifest = { updatedAt: new Date().toISOString(), links: { ...prevManifest.links, ...links }, assets, items: outItems,
  ...(feed && { kept, frames: stillKnown(frames), videos: stillKnown(videos) }) };
// Links nothing uses any more are dropped from the record (their pictures stay until --prune)
for (const l of Object.keys(manifest.links)) if (!uses.has(l) && !links[l]) delete manifest.links[l];
await store.put(MANIFEST, Buffer.from(JSON.stringify(manifest)), 'application/json', 'no-cache');

const usedAssets = Object.fromEntries([...used].filter((h) => assets[h]).map((h) => [h, assets[h]]));
mkdirSync(dirname(OUT), { recursive: true });
const rooms = cms.rooms.map(({ slug: s, name, room, description }) => ({ slug: s, name, room, description }));
let page = JSON.stringify({ generatedAt: manifest.updatedAt, base: store.base, assets: usedAssets, items: outItems, heroes, portraits, rooms, motion, report, problems }, null, 1);
// The preview site: the bucket is public, and the address of an unreleased picture is all that keeps it private. So its pages
// carry stand-in names, and the preview's own Worker (preview/worker.mjs), behind the login, knows the file behind each.
if (STAGE === 'preview') {
  const names = {};
  const secret = process.env.R2_SECRET_ACCESS_KEY ?? 'local';
  for (const h of new Set([...Object.keys(usedAssets), ...Object.values(portraits).map((p) => p.base.slice(4, 20)), ...[...spinOf.values()].flat(), ...Object.values(stillKnown(videos))])) {
    const other = hmac(secret, `preview:${h}`).toString('hex').slice(0, 16);
    names[other] = h;
    page = page.replaceAll(h, other);
  }
  page = page.replaceAll(`${store.base}/`, '/m/').replace(`"base": ${JSON.stringify(store.base)}`, '"base": "/m"');
  writeFileSync(join(process.cwd(), 'preview', 'names.json'), JSON.stringify(names));
}
writeFileSync(OUT, page);
console.log(`sync-content: content.json written in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
