// Z-fighting fix (user, 5 Dec 2026: dark patches where the Palisades night table's bottom panel meets the stiles):
// finds triangles of one material that face the same way, lie within PLANE_TOL of each other's plane and truly overlap
// (2D separating-axis test on that plane, OVERLAP_MIN), and moves the smaller one's vertices back by PUSH along its normal,
// so the larger face (the stile) shows. Report only unless --fix.  node zfight_fix.mjs [--fix] <glb>...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import path from 'node:path';
const PLANE_TOL = 0.001, PUSH = 0.0012, OVERLAP_MIN = 1e-6, NORMAL_DOT = 0.98; // metres, m²; rounded edges facet differently, hence the normal tolerance
const args = process.argv.slice(2), FIX = args.includes('--fix');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
// area of the intersection of two convex 2D polygons (Sutherland–Hodgman)
const clip = (subj, clipP) => {
  let out = subj;
  for (let i = 0; i < clipP.length && out.length; i++) {
    const A = clipP[i], B = clipP[(i + 1) % clipP.length], inp = out; out = [];
    const side = (p) => (B[0]-A[0])*(p[1]-A[1]) - (B[1]-A[1])*(p[0]-A[0]);
    for (let j = 0; j < inp.length; j++) {
      const P = inp[j], Q = inp[(j + 1) % inp.length], sp = side(P), sq = side(Q);
      if (sp >= 0) out.push(P);
      if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([P[0] + t*(Q[0]-P[0]), P[1] + t*(Q[1]-P[1])]); }
    }
  }
  return out;
};
const area2 = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i+1)%p.length]; s += a[0]*b[1]-a[1]*b[0]; } return s / 2; };
for (const file of args.filter((a) => !a.startsWith('--'))) {
  const doc = await io.read(file);
  let total = 0; const report = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const M = node.getWorldMatrix(), Minv = null;
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'), idx = prim.getIndices(); if (!idx) continue;
      const q = [0,0,0], W = (i) => { pos.getElement(i, q); return [0,1,2].map(r => M[r]*q[0]+M[4+r]*q[1]+M[8+r]*q[2]+M[12+r]); };
      const tris = [];
      for (let t = 0; t < idx.getCount(); t += 3) {
        const ii = [idx.getScalar(t), idx.getScalar(t+1), idx.getScalar(t+2)], P = ii.map(W);
        const c = cross(sub(P[1], P[0]), sub(P[2], P[0])), L = Math.hypot(...c); if (L < 1e-10) continue;
        const n = c.map((v) => v / L);
        tris.push({ ii, P, n, d: dot(n, P[0]), area: L / 2 });
      }
      // bucket by rounded normal
      const buckets = new Map();
      for (const t of tris) { const k = t.n.map((v) => Math.round(v * 4)).join(','); (buckets.get(k) ?? buckets.set(k, []).get(k)).push(t); }
      const push = new Map(); // vertex index -> normal
      for (const g of buckets.values()) {
        g.sort((a, b) => a.d - b.d);
        for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length && g[j].d - g[i].d < PLANE_TOL * 4; j++) {
          if (Math.abs(dot(g[i].n, g[j].P[0]) - g[i].d) > PLANE_TOL && Math.abs(dot(g[j].n, g[i].P[0]) - g[j].d) > PLANE_TOL) continue;
          const A = g[i], B = g[j]; if (dot(A.n, B.n) < NORMAL_DOT) continue;
          if (A.ii.some((v) => B.ii.includes(v))) continue; // neighbours in one surface
          const n = A.n, u0 = Math.abs(n[0]) < 0.9 ? [1,0,0] : [0,1,0], u = cross(n, u0), ul = Math.hypot(...u), U = u.map((x) => x/ul), V = cross(n, U);
          const pr = (P) => P.map((p) => [dot(p, U), dot(p, V)]);
          let pa = pr(A.P), pb = pr(B.P); if (area2(pa) < 0) pa = pa.reverse(); if (area2(pb) < 0) pb = pb.reverse();
          const ov = Math.abs(area2(clip(pa, pb)));
          if (ov < OVERLAP_MIN) continue;
          const small = A.area <= B.area ? A : B;
          for (const v of small.ii) push.set(v, small.n);
          total++;
          if (report.length < 6) report.push(`${mesh.getName()} ${prim.getMaterial()?.getName()} overlap ${(ov*1e6).toFixed(0)}mm² at ${small.P[0].map((x) => Math.round(x*1000)).join(',')}`);
        }
      }
      if (FIX && push.size) {
        // Move every copy of a pushed position (faces split at UV seams keep their own copies; moving one copy alone
        // opens a crack). Vertex positions are local: the push is scaled back by the node's scale (no rotation here).
        const s = Math.hypot(M[0], M[1], M[2]) || 1, keyOf = (v) => { pos.getElement(v, q); return q.map((x) => Math.round(x * 1e5)).join(','); };
        const byKey = new Map();
        for (const [v, n] of push) byKey.set(keyOf(v), n);
        for (let v = 0; v < pos.getCount(); v++) {
          const n = byKey.get(keyOf(v)); if (!n) continue;
          pos.getElement(v, q); pos.setElement(v, [q[0] - n[0]*PUSH/s, q[1] - n[1]*PUSH/s, q[2] - n[2]*PUSH/s]);
        }
      }
    }
  }
  console.log(path.basename(file), total ? `${total} overlapping pairs${FIX ? ' fixed' : ''}` : 'clean', report.length ? '\n  ' + report.join('\n  ') : '');
  if (FIX && total) await io.write(file, doc);
}
