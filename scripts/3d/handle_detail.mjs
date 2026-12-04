// Handle detail from the product photos (user, 4 Dec 2026: "detail handler, warna, dan juga berikan bump").
// For every GLB with TS_HANDLE: box-projected UVs on the handle parts (in metres, along the pull's length), a brushed
// normal map (scripts/3d/textures/brushed_nrm.jpg, BRUSH_TILE_M per tile) and the colour/roughness of the collection's
// photo hardware. Also lifts TS_WOOD's bump to WOOD_NRM where a model had less (Beechwood was 0.8).
// Run from a folder with @gltf-transform/core + extensions: node handle_detail.mjs <glb>...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'node:fs';
import path from 'node:path';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const BRUSH = fs.readFileSync(path.join(HERE, 'textures/brushed_nrm.jpg'));
const BRUSH_TILE_M = 0.05, WOOD_NRM = 1.6;
// Hardware per collection, from the item photos (sRGB, metallic, roughness, normal strength)
const HW = {
  dh: ['#c9a66e', 1, 0.42, 0.55], // aged brass tab pull, satin
  pa: ['#c9a66e', 1, 0.42, 0.55], // same brass as Doheny
  za: ['#c9a66e', 1, 0.40, 0.55], // slim brass bar pull
  ca: ['#c2a473', 1, 0.42, 0.55], // brass plate with the leather wrap (TS_LEATHER stays)
  bw: ['#4a3f35', 1, 0.45, 0.6], // dark bronze pull in the milled pocket
};
const lin = (h) => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const file of process.argv.slice(2)) {
  const doc = await io.read(file);
  const root = doc.getRoot();
  const log = [];
  const wood = root.listMaterials().find((m) => m.getName() === 'TS_WOOD');
  if (wood?.getNormalTexture() && wood.getNormalScale() < WOOD_NRM) { log.push(`wood nrm ${wood.getNormalScale()}->${WOOD_NRM}`); wood.setNormalScale(WOOD_NRM); }
  const handle = root.listMaterials().find((m) => m.getName() === 'TS_HANDLE');
  const hw = HW[path.basename(file).slice(0, 2)];
  if (handle && hw) {
    let tex = root.listTextures().find((t) => t.getName() === 'brushed_nrm');
    if (!tex) tex = doc.createTexture('brushed_nrm').setImage(new Uint8Array(BRUSH)).setMimeType('image/jpeg').setURI('brushed_nrm.jpg');
    handle.setBaseColorFactor([...lin(hw[0]), 1]).setMetallicFactor(hw[1]).setRoughnessFactor(hw[2]);
    handle.setNormalTexture(tex).setNormalScale(hw[3]);
    const buf = root.listBuffers()[0];
    let parts = 0;
    for (const node of root.listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      const M = node.getWorldMatrix();
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMaterial() !== handle) continue;
        const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL');
        const n = pos.getCount(), uv = new Float32Array(n * 2), p = [0, 0, 0], q = [0, 0, 0];
        for (let i = 0; i < n; i++) {
          pos.getElement(i, p);
          const w = [0, 1, 2].map((r) => M[r] * p[0] + M[4 + r] * p[1] + M[8 + r] * p[2] + M[12 + r]);
          let ax = 2;
          if (nor) {
            nor.getElement(i, q);
            const wn = [0, 1, 2].map((r) => Math.abs(M[r] * q[0] + M[4 + r] * q[1] + M[8 + r] * q[2]));
            ax = wn.indexOf(Math.max(...wn));
          }
          // Strokes run along X (the pulls lie along the drawer); on faces facing X they run along Z
          const u = ax === 0 ? w[2] : w[0];
          const v = ax === 1 ? w[2] : ax === 0 ? w[1] : w[1];
          uv[2 * i] = u / BRUSH_TILE_M; uv[2 * i + 1] = v / BRUSH_TILE_M;
        }
        const acc = doc.createAccessor().setType('VEC2').setArray(uv).setBuffer(buf);
        prim.setAttribute('TEXCOORD_0', acc);
        parts++;
      }
    }
    log.push(`handle ${hw[0]} r${hw[2]} brushed on ${parts} parts`);
  }
  if (log.length) { await io.write(file, doc); console.log(path.basename(file), log.join('; ')); }
}
