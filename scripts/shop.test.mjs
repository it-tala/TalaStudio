// The container load (src/lib/shop/pack.mjs): every carton counted, inside the walls, none inside another, all supported.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planAll, typesOf } from '../src/lib/shop/pack.mjs';
import { cartonsOf, isGlass } from '../src/data/cartons.mjs';

const box = { id: '40hc', l: 12032, w: 2350, h: 2700 }, rule = { gap: 15, top: 100, door: 100, layers: 3 };
const names = { 'DH-106': 'Mirror' };
const piece = (c) => ({ cartons: cartonsOf(c, names[c] ?? '', null).cartons, glass: isGlass(c, names[c] ?? '') });
const over = (a, b, x, l) => Math.min(a[x] + a[l], b[x] + b[l]) - Math.max(a[x], b[x]);

for (const [name, list] of [
  ['one container', { 'DH-101': 20, 'DH-103': 40, 'DH-104': 20, 'DH-106': 20 }],
  ['several containers', { 'DH-101': 60, 'DH-103': 120, 'DH-104': 60 }],
]) test(name, () => {
  const types = typesOf(list, piece), { loads, rest } = planAll(types, box, rule);
  const wanted = types.reduce((s, t) => s + t.n, 0);
  assert.equal(loads.reduce((s, l) => s + l.placed.length, 0) + rest.reduce((s, t) => s + t.n, 0), wanted);
  if (name === 'one container') assert.equal(loads.length, 1); else assert.ok(loads.length > 1);
  for (const { placed } of loads) placed.forEach((a, i) => {
    assert.ok(a.x >= 0 && a.y >= 0 && a.z >= 0 && a.x + a.l <= box.l - rule.door && a.y + a.w <= box.w && a.z + a.h <= box.h - rule.top, 'inside');
    let held = 0;
    placed.forEach((b, j) => {
      if (i === j) return;
      const flat = over(a, b, 'x', 'l') > 0 && over(a, b, 'y', 'w') > 0;
      if (flat) assert.ok(over(a, b, 'z', 'h') <= 0, 'no overlap');
      if (flat && b.z + b.h === a.z) {
        held += over(a, b, 'x', 'l') * over(a, b, 'y', 'w');
        assert.ok(b.t.kg >= a.t.kg, 'nothing heavier on top');
        if (b.t.fragile) assert.equal(a.t.key, b.t.key, 'glass carries only itself');
      }
    });
    if (a.z) assert.ok(held >= 0.8 * a.l * a.w, 'supported');
  });
});
