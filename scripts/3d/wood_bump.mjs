// Wood bump (user, 4 Dec 2026: "berikan bump sehingga terlihat seperti kayu asli"): TS_WOOD normal scale x1.6 in every GLB
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'fs';
const dir = process.argv[2], k = +process.argv[3];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.glb'))) {
  const doc = await io.read(dir + f); let n = 0;
  for (const m of doc.getRoot().listMaterials()) if (/^TS_WOOD/.test(m.getName()) && m.getNormalTexture()) { m.setNormalScale(+(m.getNormalScale() * k).toFixed(2)); n++; }
  if (n) { await io.write(dir + f, doc); console.log(f, n); }
}
