// The container load, carton by carton. Used by the browser (in worker.ts, off the page's own thread), by the landing
// page's drawing at build time, and by scripts/shop.test.mjs. All sizes in mm.
// types: [{ key, id, n, l, w, h, kg, fragile }], box: { id, l, w, h }, rule: { gap, top, door, layers }.
// An estimate: Tala confirms the loading plan with the quote.

// Places every carton one by one. All sizes in mm; every carton is counted with the allowance on each side it can bulge.
// Rules: upright only, within the loading height and length, at least 80% of the base supported,
// nothing heavier on top of something lighter, and a fragile carton carries only the same item, up to a set number of layers.
function packOnce(types, box, rule, k, bound) {
  const placed = [], left = [];
  let pts = [[0, 0, 0]];
  const flip = k & 1, wide = k & 2, L = bound ? bound.len : box.l - rule.door;
  let out = 0;
  const W = box.w, H = box.h - rule.top;
  for (const g of types) {
    const t = g.part || g;
    const a = [t.l + rule.gap, t.w + rule.gap], h = t.h + rule.gap;
    const turns = a[0] === a[1] ? [a] : flip ? [a, [a[1], a[0]]] : [[a[1], a[0]], a];
    for (let n = 0; n < g.n; n++) {
      let best = null;
      pts.sort((p, q) => p[0] - q[0] || p[2] - q[2] || p[1] - q[1]);
      for (const p of pts) {
        if (best && p[0] >= best.s) break;
        if (p[2] + h > H) continue;
        for (const [l, w] of turns) {
          const x = p[0], y = p[1], z = p[2], s = wide ? x + l : x + l / 1000;
          if (x + l > L || y + w > W || (best && s >= best.s)) continue;
          let ok = true, area = 0, layer = 1;
          for (const b of placed) {
            const ox = Math.min(x + l, b.x + b.l) - Math.max(x, b.x), oy = Math.min(y + w, b.y + b.w) - Math.max(y, b.y);
            if (ox <= 0 || oy <= 0) continue;
            if (z < b.z + b.h && b.z < z + h) { ok = false; break; }
            if (b.z + b.h === z) {
              if (b.t.kg < t.kg || (b.t.fragile && (b.t !== t || b.layer >= rule.layers))) { ok = false; break; }
              area += ox * oy; if (b.t === t) layer = Math.max(layer, b.layer + 1);
            }
          }
          if (ok && (z === 0 || area >= 0.8 * l * w)) best = { x, y, z, l, w, h, t, layer, s };
        }
      }
      if (!best) { left.push({ t, n: g.n - n }); out += (g.n - n) * t.l * t.w * t.h; if (bound && out > bound.outVol) return null; break; }
      placed.push(best);
      const { x, y, z, l, w } = best, X = x + l, Y = y + w, Z = z + h;
      pts = pts.filter((p) => !(p[0] >= x && p[0] < X && p[1] >= y && p[1] < Y && p[2] >= z && p[2] < Z));
      [[X, y, z], [X, 0, z], [X, y, 0], [X, 0, 0], [x, Y, z], [x, Y, 0], [x, y, Z], [x, 0, Z]].forEach((p) => {
        if (p[0] < L && p[1] < W && p[2] < H && !pts.some((q) => q[0] === p[0] && q[1] === p[1] && q[2] === p[2])) pts.push(p);
      });
    }
  }
  return { placed, left, out: left.reduce((s, x) => s + x.n, 0), outVol: out, list: types, k, len: placed.reduce((m, b) => Math.max(m, b.x + b.l), 0) };
}
const TRIES = 40;
const packs = new Map(), hints = new Map();
const keyFor = (types, box, rule) => JSON.stringify([box.id, rule, types.map((t) => [t.key, t.n]).sort()]);
export function pack(types, box, rule, tries = TRIES) {
  const id = keyFor(types, box, rule), key = id + tries;
  if (packs.has(key)) return packs.get(key);
  const orders = [(a, b) => b.kg - a.kg, (a, b) => b.l * b.w - a.l * a.w, (a, b) => b.l * b.w * b.h - a.l * a.w * a.h, (a, b) => b.h - a.h];
  let best = null;
  const total = types.reduce((s, t) => s + t.n, 0);
  const attempt = (list, k) => {
    // Once everything fits, another try only counts if it is shorter
    const r = packOnce(list, box, rule, k, best && { len: best.outVol ? box.l - rule.door : best.len - 1, outVol: best.outVol });
    if (r && (!best || r.outVol < best.outVol || (r.outVol === best.outVol && r.len < best.len))) best = r;
  };
  if (hints.has(id)) attempt(...hints.get(id));
  orders.forEach((by) => [0, 1, 2, 3].forEach((k) => attempt(types.slice().sort((a, b) => !!a.fragile - !!b.fragile || by(a, b) || (a.key < b.key ? -1 : 1)), k)));
  // More tries in shuffled order, with each item split in two groups. The seed is fixed, so the same list always gives the same result.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; types.length > 1 && i < (total < 200 ? tries : tries / 4); i++) {
    const parts = types.flatMap((t) => { const n = Math.round(t.n * rnd()); return [{ t, n }, { t, n: t.n - n }]; }).filter((p) => p.n);
    attempt(parts.map((p) => ({ p, r: (p.t.fragile ? 1 : 0) + p.t.kg / -200 + rnd() * 0.6 })).sort((a, b) => a.r - b.r).map((x) => ({ part: x.p.t, n: x.p.n })), i & 3);
  }
  // Loading order: from the front wall to the doors, and never before the cartons underneath
  const seen = new Set(), order = [];
  const visit = (b) => { if (seen.has(b)) return; seen.add(b); best.placed.filter((u) => u.z + u.h === b.z && u.x < b.x + b.l && b.x < u.x + u.l && u.y < b.y + b.w && b.y < u.y + u.w).forEach(visit); order.push(b); };
  best.placed.slice().sort((a, b) => a.x - b.x || a.z - b.z || a.y - b.y).forEach(visit);
  best.placed = order;
  if (packs.size > 60) packs.clear();
  packs.set(key, best);
  return best;
}
// How many more of an item (up to max) go in without moving anything; the load it leads to is remembered, so adding them always works
function room(types, extra, box, rule, max) {
  const now = pack(types, box, rule);
  if (now.out) return 0;
  const same = now.list.map((g) => g.part || g);
  const add = extra.map((e) => same.find((t) => t.key === e.key) || e);
  for (let n = max; n > 0; n--) {
    const list = [...now.list, ...add.map((t) => ({ part: t, n }))];
    const r = packOnce(list, box, rule, now.k);
    if (r.out) { n = Math.min(n, n - Math.max(...r.left.map((x) => x.n)) + 1); continue; }
    hints.set(keyFor(more(types, extra, n), box, rule), [list, now.k]);
    return n;
  }
  return 0;
}
const more = (types, extra, n) => [...types.map((t) => (extra.some((e) => e.key === t.key) ? { ...t, n: t.n + n } : t)), ...extra.filter((e) => !types.some((t) => t.key === e.key)).map((e) => ({ ...e, n }))];
// What goes in when the list is too big: whole pieces only, in the same mix as the list, then topped up item by item
function loadList(types, box, rule) {
  const all = pack(types, box, rule);
  if (!all.out) return all;
  const part = (f) => types.map((t) => ({ ...t, n: Math.floor(t.n * f) })).filter((t) => t.n);
  let lo = 0, hi = 1;
  for (let i = 0; i < 7; i++) { const f = (lo + hi) / 2; if (pack(part(f), box, rule, 0).out) hi = f; else lo = f; }
  let load = part(lo);
  hints.set(keyFor(load, box, rule), [pack(load, box, rule, 0).list, pack(load, box, rule, 0).k]);
  [...new Set(types.map((t) => t.id))].forEach((id) => {
    const want = types.filter((t) => t.id === id), has = load.find((t) => t.id === id);
    const n = room(load, want.map((t) => ({ ...t, n: 0 })), box, rule, want[0].n - (has ? has.n : 0));
    if (n) load = more(load, want.map((t) => ({ ...t, n: 0 })), n);
  });
  const best = pack(load, box, rule);
  return { ...best, left: types.map((t) => ({ t, n: t.n - (load.find((x) => x.key === t.key) || { n: 0 }).n })).filter((x) => x.n) };
}
// What does not fit goes into a second container of the same size, and so on; past the limit it stays in rest
export const MOST = 5;
const plans = new Map();
export function planAll(types, box, rule) {
  const key = keyFor(types, box, rule);
  if (plans.has(key)) return plans.get(key);
  const loads = [];
  let rest = types;
  while (rest.length && loads.length < MOST) {
    const r = loadList(rest, box, rule);
    if (!r.placed.length) break;
    loads.push(r);
    rest = r.left.map(({ t, n }) => ({ ...t, n }));
  }
  if (plans.size > 40) plans.clear();
  const out = { loads, rest };
  plans.set(key, out);
  return out;
}

// One type per carton of an item: a bed is two cartons
export const typesOf = (counts, piece) => Object.entries(counts).flatMap(([id, n]) => {
  const p = piece(id);
  return p?.cartons && n > 0 ? p.cartons.map(([l, w, h, kg], i) => ({ key: `${id}/${i}`, id, no: i, n, l, w, h, kg, fragile: !!p.glass })) : [];
});
