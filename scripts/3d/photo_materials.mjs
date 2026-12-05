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
  'dh-101.glb': { TS_BEDDING: ['#f1ece4', 0.92], TS_BEDDING_B: ['#d3c1a8', 0.92] }, // Doheny beds: white bedding, beige pillows (were khaki, brown)
  'dh-102.glb': { TS_BEDDING: ['#f1ece4', 0.92], TS_BEDDING_B: ['#d3c1a8', 0.92] },
  'za-201.glb': { TS_FABRIC: ['#e3c8a0', 0.92], TS_FABRIC_B: ['#e3c8a0', 0.92] }, // Zuma sofa: warm khaki linen of the photo
  'za-205.glb': { TS_FABRIC: ['#e3c8a0', 0.92], TS_FABRIC_B: ['#e3c8a0', 0.92] }, // Zuma armchair: the same
  'za-101.glb': { TS_LEATHER: ['#c47a48', 0.6] }, // Zuma bed: the photo's rust accent pillows (were dark brown)
  'za-102.glb': { TS_LEATHER: ['#c47a48', 0.6] },
  'ca-201.glb': { TS_FABRIC: ['#e9e1d0', 0.92], TS_ACCENT: ['#c9bba8', 0.92] }, // Calabasas sofa: warm cream like the armchair, beige pillows (were brown)
};
const lin = (h) => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const file of process.argv.slice(2)) {
  const doc = await io.read(file), log = [], f = path.basename(file);
  for (const m of doc.getRoot().listMaterials()) {
    if (m.getName() === 'TS_GLASS' && m.getMetallicFactor() > 0.5) { m.setEmissiveFactor(lin(MIRROR_GLOW)); log.push('mirror glow'); }
    // Palisades drawer boxes (TS_INTERIOR, no UVs): seen from inside the open shelf as a dark brown ceiling band; the
    // photos show pale oak there (user, 5 Dec 2026), so a flat pale oak like the Pacific Sand finish
    if (m.getName() === 'TS_INTERIOR') { m.setBaseColorFactor([...lin('#e8d3b2'), 1]).setRoughnessFactor(0.8); log.push('interior pale oak'); }
    // The Venetian mirror's etched-glass frame (Zuma): as light and silvery as the photo, like the mirror glass
    if (m.getName() === 'TS_GLASS_FRAME') { m.setEmissiveFactor(lin('#9d988f')).setRoughnessFactor(0.18); log.push('frame glow'); }
    const fx = FABRIC[f]?.[m.getName()];
    if (fx) { m.setBaseColorFactor([...lin(fx[0]), 1]).setRoughnessFactor(fx[1]); log.push(`${m.getName()} ${fx[0]}`); }
  }
  if (log.length) { await io.write(file, doc); console.log(f, log.join('; ')); }
}
