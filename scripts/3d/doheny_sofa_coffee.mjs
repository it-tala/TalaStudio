// DH-201 sofa + DH-209 coffee table, 4 Dec 2026: new shared textures embedded (natural oak, linen weave), cream fabric
// as in the team's render, hammered bronze-tinted glass. Usage: node tweak_doheny.mjs IN_DIR OUT_DIR TEX_DIR
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'fs';
const [inDir, outDir, tex] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const img = (f) => new Uint8Array(fs.readFileSync(`${tex}/${f}`));
const swap = (t, f) => t && t.setImage(img(f)).setMimeType('image/jpeg');
const lin = (h) => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
for (const f of ['dh-201.glb', 'dh-209.glb']) {
  const doc = await io.read(`${inDir}/${f}`);
  for (const m of doc.getRoot().listMaterials()) {
    const n = m.getName();
    if (n === 'TS_WOOD') { swap(m.getBaseColorTexture(), 'wood_NO_1k.jpg'); swap(m.getNormalTexture(), 'wood_NO_nrm_1k.jpg'); m.setRoughnessFactor(0.7); }
    if (n === 'TS_FABRIC') {
      swap(m.getBaseColorTexture(), 'weave_col_1k.jpg'); swap(m.getNormalTexture(), 'weave_nrm_1k.jpg');
      // the render's cream (#e2d8cc seen in the lit seat) over the weave's mean 0.792
      m.setBaseColorFactor([...lin('#e2d8cc').map((c) => Math.min(1, c / 0.792)), 1]);
      m.setNormalScale(1.0); m.setRoughnessFactor(0.95);
      const sh = m.getExtension('KHR_materials_sheen');
      if (sh) { sh.setSheenColorFactor(lin('#e2d8cc')); sh.setSheenRoughnessFactor(0.55); }
    }
    if (n === 'TS_GLASS') {
      swap(m.getNormalTexture(), 'glass_hammered_nrm.jpg');
      m.setNormalScale(0.75).setBaseColorFactor([0.58, 0.52, 0.45, 0.5]).setRoughnessFactor(0.04);
    }
  }
  await io.write(`${outDir}/${f}`, doc);
  console.log(f, (fs.statSync(`${outDir}/${f}`).size / 1e6).toFixed(2), 'MB');
}
