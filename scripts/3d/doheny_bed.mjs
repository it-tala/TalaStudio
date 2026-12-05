// Doheny beds (DH-101/102) dressed as in their photo (user, 5 Dec 2026: "warna fabricnya seperti ini default nya"):
// cream bouclé headboard (the shared fabric_* bouclé, so the viewer swaps it in at 1k/2k), plain white cotton duvet and
// pillows (sateen_col_1k: our weave toned down, with a light normal), taupe throw and accent pillows.
// Run from a folder with @gltf-transform/core + extensions: node doheny_bed.mjs <repo>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'node:fs';
import path from 'node:path';
const repo = process.argv[2];
const T = (p) => new Uint8Array(fs.readFileSync(path.join(repo, p)));
const lin = (h) => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of ['dh-101.glb', 'dh-102.glb']) {
  const file = path.join(repo, 'public/3d/models', f), doc = await io.read(file);
  const mat = (n) => doc.getRoot().listMaterials().find((m) => m.getName() === n);
  const swap = (m, col, nrm, scale) => {
    m.getBaseColorTexture().setImage(T(col)).setMimeType('image/jpeg');
    if (nrm) m.getNormalTexture().setImage(T(nrm)).setMimeType('image/jpeg');
    if (scale !== undefined) m.setNormalScale(scale);
  };
  // the textures are shared between materials in some exports: give each its own before swapping (once)
  const users = (t) => t.listParents().filter((p) => p.propertyType === 'Material').length;
  for (const n of ['TS_FABRIC', 'TS_BEDDING']) {
    const m = mat(n);
    if (users(m.getBaseColorTexture()) > 1) m.setBaseColorTexture(m.getBaseColorTexture().clone());
    if (users(m.getNormalTexture()) > 1) m.setNormalTexture(m.getNormalTexture().clone());
  }
  swap(mat('TS_FABRIC'), 'public/3d/tex/fabric_col_1k.jpg', 'public/3d/tex/fabric_nrm_1k.jpg');
  mat('TS_FABRIC').setBaseColorFactor([...lin('#fbf4e8'), 1]).setRoughnessFactor(0.95);
  swap(mat('TS_BEDDING'), 'scripts/3d/textures/sateen_col_1k.jpg', null, 0.35);
  mat('TS_BEDDING').setBaseColorFactor([...lin('#f7f4ef'), 1]).setRoughnessFactor(0.9);
  mat('TS_BEDDING_B').setBaseColorFactor([...lin('#b3a18d'), 1]).setRoughnessFactor(0.92);
  await io.write(file, doc);
  console.log(f, 'dressed');
}
