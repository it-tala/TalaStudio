// Writes TEX_3D in src/data/models-3d.ts from the GLBs in public/3d/models (4 Dec 2026).
// For each model: the lowest texture density over its textured materials, in texture pixels per metre, for the phone
// set and the sharp set, and which fabric materials take the shared 2k fabric textures.
//   npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 && node scripts/3d/tex-density.mjs
// Densities use the area-weighted 20th percentile of UV per metre, so a few stretched triangles do not decide it.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const hash = (b) => createHash('md5').update(b).digest('hex');
const DIR = 'public/3d/models', DATA = 'src/data/models-3d.ts';
const WOOD_SCALE = 1.8; // the viewer's repeat on the shared wood (viewer.ts)
// texture pixels across one UV unit, [phone, sharp], by material name (TS_FABRIC_B, TS_BEDDING_C... count as their base)
const SETS = { TS_WOOD: [1024, 2048], TS_FABRIC: [1024, 2048], TS_ACCENT: [1024, 2048], TS_BEDDING: [1024, 2048], TS_RATTAN: [717, 717], TS_CORD: [717, 717] };
// rattan and cord: 512 px masters upscaled to 1024, counted as 1.4x the master
const setOf = (name) => SETS[(name ?? '').replace(/_[A-Z]$/, '')];
// fabric kind per material: the GLB's 1k texture is byte for byte the shared fabric_col_1k or weave_col_1k (put there by
// the GLB update), so the viewer swaps in the same texture at 2k
const KIND = { [hash(readFileSync('public/3d/tex/fabric_col_1k.jpg'))]: 'fabric', [hash(readFileSync('public/3d/tex/weave_col_1k.jpg'))]: 'weave' };
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const rows = [];
for (const f of readdirSync(DIR).filter((x) => x.endsWith('.glb')).sort()) {
  const doc = await io.read(`${DIR}/${f}`);
  const per = {}, fab = {};
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const M = node.getWorldMatrix();
    const tr = (v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2], M[1] * v[0] + M[5] * v[1] + M[9] * v[2], M[2] * v[0] + M[6] * v[1] + M[10] * v[2]];
    for (const p of mesh.listPrimitives()) {
      const name = p.getMaterial()?.getName();
      const bt = p.getMaterial()?.getBaseColorTexture();
      if (!setOf(name) || !bt) continue;
      const kind = KIND[hash(bt.getImage())];
      if (kind) fab[name] = kind;
      const pos = p.getAttribute('POSITION'), uv = p.getAttribute('TEXCOORD_0'), idx = p.getIndices();
      if (!uv) continue;
      const n = idx ? idx.getCount() : pos.getCount(), at = (i) => (idx ? idx.getScalar(i) : i);
      const A = [], B = [], C = [], a = [], b = [], c = [];
      const list = (per[name] ??= []);
      for (let i = 0; i < n; i += 3) {
        const P = tr(pos.getElement(at(i), A)), Q = tr(pos.getElement(at(i + 1), B)), R = tr(pos.getElement(at(i + 2), C));
        uv.getElement(at(i), a); uv.getElement(at(i + 1), b); uv.getElement(at(i + 2), c);
        const e1 = [Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]], e2 = [R[0] - P[0], R[1] - P[1], R[2] - P[2]];
        const w = 0.5 * Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]);
        const u = 0.5 * Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
        if (w > 1e-9) list.push([Math.sqrt(u / w), w]);
      }
    }
  }
  let lo = Infinity, hi = Infinity;
  for (const [name, list] of Object.entries(per)) {
    list.sort((x, y) => x[0] - y[0]);
    const tot = list.reduce((s, x) => s + x[1], 0);
    let acc = 0, p20 = list[0]?.[0] ?? 0;
    for (const [r, w] of list) { acc += w; if (acc >= 0.2 * tot) { p20 = r; break; } }
    const k = name === 'TS_WOOD' ? p20 * WOOD_SCALE : p20;
    lo = Math.min(lo, k * setOf(name)[0]); hi = Math.min(hi, k * setOf(name)[1]);
  }
  if (!isFinite(lo)) { lo = 6000; hi = 6000; } // no texture (the Zuma mirror): only the outline limits zoom
  const fabs = Object.keys(fab).length ? `, fab: ${JSON.stringify(fab).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'").replace(/,/g, ', ')}` : '';
  rows.push(`  '${f}': { d: [${Math.round(lo)}, ${Math.round(hi)}]${fabs} },`);
}
const src = readFileSync(DATA, 'utf8');
const out = src.replace(/(\/\/ @generated-tex-start\n)[\s\S]*?(\s*\/\/ @generated-tex-end)/, `$1${rows.join('\n')}$2`);
writeFileSync(DATA, out);
console.log(rows.join('\n'));
