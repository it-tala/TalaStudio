// Material fixes from the item photos (user, 4 Dec 2026: "selalu lihat referensi tiap item shotnya"):
// - Mirrors (TS_GLASS with metallic 1): the glass showed the dark front of the studio HDR, the photos show a light grey
//   mirror holding the room's wall. A faint warm-grey emission (MIRROR_GLOW) brings it to the photos' tone while the
//   reflection still moves with the camera.
// - Per-item fabric colours where the model's differ from the photo (FABRIC below).
// Run from a folder with @gltf-transform/core + extensions: node photo_materials.mjs <glb>...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import path from 'node:path';
const MIRROR_GLOW = '#8a857f';
// file -> material -> [sRGB, roughness]
const FABRIC = {
  'dh-205.glb': { TS_FABRIC: ['#faefe1', 0.95] }, // Doheny armchair: the sofa's cream, as in its photo (was khaki)
};
const lin = (h) => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const file of process.argv.slice(2)) {
  const doc = await io.read(file), log = [], f = path.basename(file);
  for (const m of doc.getRoot().listMaterials()) {
    if (m.getName() === 'TS_GLASS' && m.getMetallicFactor() > 0.5) { m.setEmissiveFactor(lin(MIRROR_GLOW)); log.push('mirror glow'); }
    const fx = FABRIC[f]?.[m.getName()];
    if (fx) { m.setBaseColorFactor([...lin(fx[0]), 1]).setRoughnessFactor(fx[1]); log.push(`${m.getName()} ${fx[0]}`); }
  }
  if (log.length) { await io.write(file, doc); console.log(f, log.join('; ')); }
}
