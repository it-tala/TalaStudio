// The container seen from its long side, as SVG: used at build time (landing page) and in the browser (container page).
// placed: cartons in loading order [{ x, y, z, l, w, h, color, label }], box: inside size, rule: free space (data/shop.ts)
const ink = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#26221E' : '#FFFFFF'; };
const mix = (hex, to, f) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - f) + to * f).toString(16).padStart(2, '0')).join('');

// Colours of the pieces, given out in the order they are added
export const palette = ['#7D4F32', '#D9B88F', '#4D4137', '#9FB4BC', '#B98A5C', '#5F7480', '#E0CFB4', '#8B7A5E', '#2F5A6B', '#C9BDAE', '#A5764C', '#6B6253'];

export function drawContainer(placed, box, rule, { step = placed.length, pick = -1, title = '' } = {}) {
  const W0 = 1200, pad = 6, k = (W0 - pad * 2) / (box.l + box.w * 0.4), height = Math.round((box.h + box.w * 0.3) * k + pad * 2);
  const P = (x, y, z) => `${(pad + (x + y * 0.4) * k).toFixed(1)},${(height - pad - (z + y * 0.3) * k).toFixed(1)}`;
  const poly = (pts, attrs) => `<polygon points="${pts.join(' ')}" ${attrs}/>`;
  const { l: L, w: W, h: H } = box;
  const out = [
    poly([P(0, 0, 0), P(L, 0, 0), P(L, W, 0), P(0, W, 0)], 'fill="#D9D3C8" stroke="#6E6A62"'),
    poly([P(0, W, 0), P(L, W, 0), P(L, W, H), P(0, W, H)], 'fill="#FBFBF9" stroke="#6E6A62"'),
    poly([P(0, 0, 0), P(0, W, 0), P(0, W, H), P(0, 0, H)], 'fill="#ECEAE4" stroke="#6E6A62"'),
  ];
  // Draw what is hidden first: a carton waits for everything behind, left of or under it
  const shown = placed.slice(0, step).map((b, i) => ({ ...b, i }));
  const under = (a, b) => (a.y >= b.y + b.w || a.x + a.l <= b.x || a.z + a.h <= b.z) && !(b.y >= a.y + a.w || b.x + b.l <= a.x || b.z + b.h <= a.z);
  const done = new Set(), order = [];
  const visit = (b) => { if (done.has(b)) return; done.add(b); for (const a of shown) if (a !== b && !done.has(a) && under(a, b)) visit(a); order.push(b); };
  shown.sort((a, b) => b.y - a.y || a.x - b.x || a.z - b.z).forEach(visit);
  const s = rule.gap / 2;
  for (const b of order) {
    const x = b.x + s, y = b.y + s, z = b.z, X = b.x + b.l - s, Y = b.y + b.w - s, Z = b.z + b.h - rule.gap;
    const on = pick === b.i, line = `stroke="${on ? '#D98A2B' : '#26221E'}" stroke-width="${on ? 4 : 1}" stroke-linejoin="round"`;
    const fw = (X - x) * k - 4, fh = (Z - z) * k - 2;
    const [cx, cy] = P((x + X) / 2, y, (z + Z) / 2).split(',').map(Number);
    let text = '';
    for (const [px, turn] of [[13, 0], [11, 0], [11, 1], [9, 0]]) {
      const tw = b.label.length * px * 0.58;
      if (turn ? tw <= fh && px <= fw : tw <= fw && px <= fh) {
        text = `<text x="${cx}" y="${cy}" font-size="${px}" fill="${ink(b.color)}"${turn ? ` transform="rotate(-90 ${cx} ${cy})"` : ''}>${b.label}</text>`;
        break;
      }
    }
    out.push(`<g data-i="${b.i}">`
      + poly([P(x, y, Z), P(X, y, Z), P(X, Y, Z), P(x, Y, Z)], `fill="${mix(b.color, 255, 0.24)}" ${line}`)
      + poly([P(X, y, z), P(X, Y, z), P(X, Y, Z), P(X, y, Z)], `fill="${mix(b.color, 0, 0.24)}" ${line}`)
      + poly([P(x, y, z), P(X, y, z), P(X, y, Z), P(x, y, Z)], `fill="${b.color}" ${line}`) + text + '</g>');
  }
  const e = L - rule.door, dash = (a, b) => `<path d="M${a}L${b}" stroke="#6E6A62" stroke-width="1.5" stroke-dasharray="6 5"/>`;
  out.push(dash(P(0, 0, H - rule.top), P(L, 0, H - rule.top)), dash(P(e, 0, 0), P(e, 0, H)),
    poly([P(0, 0, 0), P(L, 0, 0), P(L, 0, H), P(0, 0, H)], 'fill="none" stroke="#26221E" stroke-width="3"'),
    poly([P(0, 0, H), P(L, 0, H), P(L, W, H), P(0, W, H)], 'fill="none" stroke="#26221E"'),
    poly([P(L, 0, 0), P(L, W, 0), P(L, W, H), P(L, 0, H)], 'fill="none" stroke="#26221E"'));
  return `<svg class="boxes" viewBox="0 0 ${W0} ${height}" role="img" aria-label="${title.replace(/[<>&"]/g, '')}" xmlns="http://www.w3.org/2000/svg" text-anchor="middle" dominant-baseline="central">${out.join('')}</svg>`;
}

// The cartons of one load with their colour and code: 104-3 is the third carton of piece 104, counted over all containers
export function label(loads, colorOf, codeOf) {
  const n = {};
  return loads.map((load) => load.map((b) => { n[codeOf(b.id)] = (n[codeOf(b.id)] ?? 0) + 1; return { ...b, color: colorOf(b.id), label: `${codeOf(b.id)}-${n[codeOf(b.id)]}` }; }));
}
