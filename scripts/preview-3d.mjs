// The 3D preview (branch build only, never merge to main): puts the rotation sets that are in the bucket but not on the
// website yet into this build. The live site, its record and the workspace's "Show on website" marks are not touched.
//
// The bucket is public and this repo too, and the address of an unreleased picture is all that keeps it private. So
// preview-3d.json holds, per item code, one-way marks in turning order: the first 16 digits of sha256('3d-preview:' + hash).
// The build lists the bucket, finds the file behind each mark, and copies it into the deploy as /m/3d/<mark>/<width>.webp.
// No address, and nothing it can be worked out from, is written to a page or the build log.
import { createHash, createHmac } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

if (process.env.WORKERS_CI_BRANCH === 'main') { console.error('preview-3d: this build is a preview and must not replace the live site.'); process.exit(1); }
const need = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'].filter((k) => !process.env[k]);
if (need.length) { console.error(`preview-3d: ${need.join(', ')} not set.`); process.exit(1); }

const WIDTHS = [480, 1440];
const sha256 = (d) => createHash('sha256').update(d).digest('hex');
const hmac = (k, d) => createHmac('sha256', k).update(d).digest();
const esc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

async function r2Get(key = '', query = {}) {
  const host = `${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const path = `/${process.env.R2_BUCKET}${key && `/${key}`}`;
  const qs = Object.entries(query).map(([k, v]) => `${esc(k)}=${esc(v)}`).sort().join('&');
  for (let i = 1; ; i++) {
    const now = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
    const scope = `${now.slice(0, 8)}/auto/s3/aws4_request`;
    const empty = sha256('');
    const names = 'host;x-amz-content-sha256;x-amz-date';
    const canonical = ['GET', path, qs, `host:${host}`, `x-amz-content-sha256:${empty}`, `x-amz-date:${now}`, '', names, empty].join('\n');
    const k = ['auto', 's3', 'aws4_request'].reduce(hmac, hmac(`AWS4${process.env.R2_SECRET_ACCESS_KEY}`, now.slice(0, 8)));
    const sig = hmac(k, ['AWS4-HMAC-SHA256', now, scope, sha256(canonical)].join('\n')).toString('hex');
    try {
      const r = await fetch(`https://${host}${path}${qs && `?${qs}`}`, { signal: AbortSignal.timeout(30_000), headers: {
        'x-amz-content-sha256': empty, 'x-amz-date': now,
        Authorization: `AWS4-HMAC-SHA256 Credential=${process.env.R2_ACCESS_KEY_ID}/${scope}, SignedHeaders=${names}, Signature=${sig}` } });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      throw Object.assign(new Error(`HTTP ${r.status}`), { final: r.status < 500 && r.status !== 429 });
    } catch (e) {
      if (e.final || i >= 4) throw new Error(`the bucket answered ${e.message} (${key ? 'a render' : 'the list'})`);
      await new Promise((ok) => setTimeout(ok, 500 * i));
    }
  }
}

const sets = JSON.parse(readFileSync(new URL('./preview-3d.json', import.meta.url), 'utf8'));
const t0 = Date.now();

// mark -> hash, for everything in the bucket
const byMark = new Map();
for (let token = ''; ;) {
  const xml = (await r2Get('', { 'list-type': '2', prefix: 'img/', delimiter: '/', 'max-keys': '1000', ...(token && { 'continuation-token': token }) })).toString();
  for (const [, h] of xml.matchAll(/<Prefix>img\/([0-9a-f]{16})\/<\/Prefix>/g)) byMark.set(sha256(`3d-preview:${h}`).slice(0, 16), h);
  token = xml.match(/<NextContinuationToken>([^<]+)</)?.[1]?.replace(/&amp;/g, '&') ?? '';
  if (!token) break;
}

const file = join(process.cwd(), 'src', 'data', 'content.json');
const content = JSON.parse(readFileSync(file, 'utf8'));
const missing = [];
const jobs = [];
const has = new Set();
for (const [code, marks] of Object.entries(sets)) {
  const item = content.items.find((i) => i.code === code);
  // A set is shown whole or not at all
  if (!item || marks.some((m) => !byMark.has(m))) { missing.push(`${code} (${item ? 'renders missing in the bucket' : 'not on the site'})`); continue; }
  item.spin = marks;
  has.add(code);
  for (const m of marks) for (const w of WIDTHS) jobs.push([m, w]);
}
const total = jobs.length;
let bytes = 0;
const size = {}; // code -> bytes at [480, 1440]
const codeOf = new Map(Object.entries(sets).flatMap(([c, ms]) => ms.map((m) => [m, c])));
await Promise.all(Array.from({ length: 24 }, async () => {
  for (let j; (j = jobs.shift());) {
    const [mark, w] = j;
    const data = await r2Get(`img/${byMark.get(mark)}/${w}.webp`);
    const dir = join(process.cwd(), 'public', 'm', '3d', mark);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${w}.webp`), data);
    bytes += data.length;
    (size[codeOf.get(mark)] ??= [0, 0])[WIDTHS.indexOf(w)] += data.length;
  }
}));
if (!has.size) { console.error('preview-3d: no 3D view could be added.'); process.exit(1); }
content.spinBase = '/m/3d';
writeFileSync(file, JSON.stringify(content, null, 1));
// Pictures cached as on media.talastudio.net; nothing of the preview in search engines
writeFileSync(join(process.cwd(), 'public', '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow\n/m/3d/*\n  Cache-Control: public, max-age=31536000, immutable\n');

// A plain list for the team at /3d-list.html: which items have the 3D view, and how much a visitor downloads for it
// Skipped for now (owner, 30 Dec 2026): mirrors, sofas, arm chairs and beds; the 3D work is on case goods first
const skipped = (i) => /mirror|sofa|arm ?chair|\bbed\b/i.test(i.name);
const text = (v) => String(v).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const mb = (n) => `${(n / 1e6).toFixed(2)} MB`;
const all = [...content.items].sort((a, b) => a.code.localeCompare(b.code));
const list = (title, items, row) => `<h2>${title} (${items.length})</h2><table>${items.map((i) => `<tr><td>${text(i.code)}</td><td>${text(i.collection)}</td><td>${text(i.name)}</td>${row ? row(i) : ''}</tr>`).join('')}</table>`;
writeFileSync(join(process.cwd(), 'public', '3d-list.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex, nofollow"><title>3D views in this preview</title>
<style>body{font:16px/1.5 Inter,system-ui,sans-serif;max-width:720px;margin:32px auto;padding:0 16px;color:#26221e}h1{font-size:24px}h2{font-size:18px;margin-top:32px}table{border-collapse:collapse;width:100%}td{border-top:1px solid #ddd;padding:6px 8px 6px 0}</style>
<h1>3D views in this preview</h1>
${list('Without a 3D view yet', all.filter((i) => !i.spin && !skipped(i)))}
${list('With a 3D view: pictures, small set, sharp set', all.filter((i) => i.spin), (i) => `<td>${i.spin.length}</td><td>${mb(size[i.code][0])}</td><td>${mb(size[i.code][1])}</td>`)}
${list('Skipped for now: mirrors, sofas, arm chairs, beds', all.filter((i) => !i.spin && skipped(i)))}</html>`);

console.log(`preview-3d: ${has.size} 3D views, ${total} files, ${(bytes / 1e6).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (missing.length) console.log(`  left off: ${missing.join(', ')}`);
console.log(`  without 3D: ${content.items.filter((i) => !i.spin).map((i) => i.code).join(', ')}`);
