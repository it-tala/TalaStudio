// Beds of the other collections dressed as their photos, like the Doheny beds (doheny_bed.mjs) (user, 5 Dec 2026:
// "implementasikan ke semua item collection"):
// - Calabasas: knit cream throw (was charcoal), grey sleeping pillows, rust lumbar pillow, grey-blue duvet.
// - Beechwood and Zuma: plain white cotton duvet and pillows (sateen_col_1k, the toned-down weave) instead of linen.
// Run from a folder with @gltf-transform/core + extensions: node beds_from_photos.mjs <repo>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'node:fs';
import path from 'node:path';
const repo = process.argv[2];
const SATEEN = new Uint8Array(fs.readFileSync(path.join(repo, 'scripts/3d/textures/sateen_col_1k.jpg')));
const lin = (h) => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const COLOURS = { // file -> material -> sRGB
  'ca-101.glb': { TS_FABRIC_B: '#ddcfb9', TS_BEDDING: '#a3a6ab', TS_BEDDING_B: '#b8703f', TS_BEDDING_C: '#9aa0aa' },
  'ca-102.glb': { TS_FABRIC_B: '#ddcfb9', TS_BEDDING: '#a3a6ab', TS_BEDDING_B: '#b8703f', TS_BEDDING_C: '#9aa0aa' },
};
const COTTON = ['bw-101.glb', 'bw-102.glb', 'za-101.glb', 'za-102.glb']; // TS_BEDDING -> plain white cotton
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of [...Object.keys(COLOURS), ...COTTON]) {
  const file = path.join(repo, 'public/3d/models', f), doc = await io.read(file);
  const mat = (n) => doc.getRoot().listMaterials().find((m) => m.getName() === n);
  for (const [n, c] of Object.entries(COLOURS[f] ?? {})) mat(n).setBaseColorFactor([...lin(c), 1]);
  if (COTTON.includes(f)) {
    const m = mat('TS_BEDDING'), t = m.getBaseColorTexture();
    const shared = t.listParents().filter((p) => p.propertyType === 'Material').length > 1;
    (shared ? m.setBaseColorTexture(t.clone()).getBaseColorTexture() : t).setImage(SATEEN).setMimeType('image/jpeg');
    // no linen normal, and the bake's quilting AO only faint: both drew a grid on the duvet the photos show smooth
    m.setBaseColorFactor([...lin('#f7f4ef'), 1]).setNormalTexture(null).setOcclusionStrength(0.12).setRoughnessFactor(0.9);
  }
  await io.write(file, doc);
  console.log(f, 'dressed');
}
