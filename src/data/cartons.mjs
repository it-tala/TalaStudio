// Outside carton sizes per item: [length, width, height in mm, estimated gross weight in kg], one row per carton.
// From the PACKING SPEC tab of TS LINE SHEET (container pack), read 31 Dec 2026. An item that is not listed gets an
// estimate from its own size (estimate below), with the same allowances as the listed ones.
const bed = (w) => [w, [2198, 518, 382, 67]];
const king = bed([2078, 1118, 202, 39.6]);
export const cartons = {
  'DH-101': king, 'DH-102': [[1668, 1118, 202, 31.7], [2198, 518, 382, 54.5]],
  'DH-103': [[518, 518, 532, 14]], 'DH-104': [[1500, 670, 820, 87.3]], 'DH-105': [[1050, 550, 1320, 79]],
  'DH-106': [[1294, 644, 133, 19.1]], 'DH-107': [[1468, 518, 832, 38.1]], 'DH-201': [[2200, 1020, 1020, 87.1]],
  'DH-205': [[964, 864, 982, 29]], 'DH-209': [[1318, 668, 482, 40.1]], 'DH-210': [[568, 568, 582, 15.6]],
  'DH-211': [[1318, 468, 882, 28.5]], 'DH-213': [[1318, 468, 482, 23.2]],
  'CA-101': king, 'CA-102': [[2033, 1098, 202, 37.8], [2148, 518, 382, 64.1]],
  'CA-103': [[568, 518, 532, 15.4]], 'CA-104': [[1258, 628, 782, 66.6]], 'CA-105': [[668, 568, 1182, 47.8]],
  'CA-106': [[1094, 644, 158, 16.3]], 'CA-201': [[2064, 864, 842, 47.9]], 'CA-205': [[964, 864, 767, 22.8]],
  'CA-209': [[1368, 668, 532, 25.7]], 'CA-210': [[718, 478, 517, 9.3]], 'CA-213': [[1468, 528, 682, 44.1]],
  'CA-215': [[1315, 560, 1820, 83.8]],
  'PA-101': king, 'PA-102': [[1778, 1188, 202, 34], [2198, 518, 382, 57.9]],
  'PA-103': [[518, 518, 537, 14.2]], 'PA-104': [[1585, 570, 930, 87.5]], 'PA-105': [[563, 518, 1142, 34.1]],
  'PA-106': [[1094, 644, 133, 16.1]],
  'BW-101': king, 'BW-102': [[1808, 1093, 202, 33.8], [2158, 518, 382, 57.7]],
  'BW-103': [[618, 568, 582, 20.5]], 'BW-104': [[1285, 700, 820, 78.5]], 'BW-105': [[668, 568, 1182, 47.8]],
  'BW-106': [[994, 644, 188, 15]], 'BW-301': [[2168, 868, 182, 50.9], [791, 341, 355, 20.4]],
  'BW-316': [[688, 618, 942, 11.9]], 'BW-319': [[1900, 700, 1020, 116.8]], 'BW-901': [[1294, 694, 158, 20.9]],
  'ZA-101': king, 'ZA-102': [[1768, 1088, 202, 33.4], [2183, 518, 382, 57.1]],
  'ZA-103': [[718, 518, 607, 22.6]], 'ZA-104': [[1605, 650, 875, 96.5]], 'ZA-105': [[900, 600, 1320, 74.3]],
  'ZA-106': [[1094, 694, 143, 17.5]], 'ZA-201': [[2064, 914, 922, 55.3]], 'ZA-205': [[914, 914, 922, 27.4]],
  'ZA-209': [[1468, 718, 462, 25.5]], 'ZA-210': [[618, 618, 587, 12]], 'ZA-301': [[2168, 1068, 182, 63], [791, 341, 355, 25.1]],
  'ZA-316': [[648, 593, 952, 10.9]], 'ZA-319': [[1560, 600, 870, 85.2]], 'ZA-901': [[1094, 694, 143, 17.5]],
};

// Glass or mirror: loaded on top, and carries only the same item
export const isGlass = (code, name) => /mirror/i.test(name) || ['DH-209', 'DH-210'].includes(code);

const round = (n) => Math.round(n * 10) / 10;
// size = [width, depth, height] in mm; null when the item has no size yet
export function estimate(name, size) {
  if (!size) return null;
  const [w, d, h] = size;
  if (/\bbed\b/i.test(name)) {
    const kg = ((w * d) / 1e6) * 22;
    return [[w + 68, h + 68, 202, round(kg * 0.35 + 6)], [d + 68, 518, 382, round(kg * 0.65 + 6)]];
  }
  if (/mirror/i.test(name)) {
    const [a, b, t] = [w, d, h].sort((x, y) => y - x);
    return [[a + 94, b + 94, t + 108, round(((a * b) / 1e6) * 25 + 2.6)]];
  }
  const m3 = (w * d * h) / 1e9;
  if (/dining table/i.test(name)) return [[w + 68, d + 68, 182, round(m3 * 35 + 7)], [791, 341, 355, round(m3 * 15 + 1.5)]];
  const density = /drawer|dresser|tall ?boy|night|credenza|buffet/i.test(name) ? 130 : /tv|cabinet|armoire/i.test(name) ? 100
    : /sofa/i.test(name) ? 30 : /arm ?chair/i.test(name) ? 35 : /chair/i.test(name) ? 28 : /desk/i.test(name) ? 70 : 62;
  const kg = m3 * density;
  // Over about 60 kg the packing sheet moves to a stronger, larger carton
  return kg > 60 ? [[w + 100, d + 100, h + 120, round(kg * 1.2)]] : [[w + 68, d + 68, h + 82, round(kg * 1.15 + 1.5)]];
}

export const cartonsOf = (code, name, size) => {
  const known = cartons[code];
  if (known) return { cartons: known, estimated: false };
  const guess = estimate(name, size);
  return { cartons: guess, estimated: !!guess };
};
