// Baked AO (TS_WOOD occlusion, from the Blender bakes) left black speckles and near-black insides: the Doheny and
// Palisades night tables' shelf ceilings (user, 5 Dec 2026: "kenapa didalamnya ada bercak hitam? ... bagian dalam
// terlihat juga dan tidak gelap"). Each AO image gets a median filter (scripts/3d/ao_denoise.py: takes the bake noise
// out, keeps the edges) and the occlusion strength drops to AO_STRENGTH, so corners keep a soft contact shade only.
// Run from a folder with @gltf-transform/core + extensions: node ao_soften.mjs <glb>...  (idempotent: marks the texture _soft2)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const AO_STRENGTH = 0.4;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-'));
for (const file of process.argv.slice(2)) {
  const doc = await io.read(file);
  let n = 0;
  for (const m of doc.getRoot().listMaterials()) {
    const t = m.getOcclusionTexture();
    if (!t) continue;
    if (!t.getName().endsWith('_soft2')) {
      const a = path.join(tmp, 'in'), b = path.join(tmp, 'out.jpg');
      fs.writeFileSync(a, t.getImage());
      execFileSync('python3', ['-I', path.join(HERE, 'ao_denoise.py'), a, b]);
      t.setImage(new Uint8Array(fs.readFileSync(b))).setMimeType('image/jpeg').setName(t.getName().replace(/_soft$/, '') + '_soft2');
    }
    m.setOcclusionStrength(AO_STRENGTH);
    n++;
  }
  if (n) { await io.write(file, doc); console.log(path.basename(file), `AO softened (${n})`); }
}
