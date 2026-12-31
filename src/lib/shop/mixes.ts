// The ready-made containers (data/shop.ts), checked and drawn at build time with the same rules as the container page.
// A mix that does not fit one container, or names a piece the site does not have, is left out.
import { groups, type Piece } from './catalog';
import { planAll, typesOf } from './pack.mjs';
import { drawContainer, label, palette } from './draw.mjs';
import { mixes, boxes, defaultBox, loading } from '../../data/shop';

export async function readyMixes() {
  const byCode = new Map((await groups()).flatMap((g) => g.pieces).map((p) => [p.code, p]));
  const box = boxes.find((b) => b.id === defaultBox)!;
  return mixes.flatMap((m) => {
    const list = Object.entries(m.lines).map(([code, qty]) => ({ piece: byCode.get(code) as Piece, qty }));
    if (list.some((l) => !l.piece?.cartons)) return [];
    const plan = planAll(typesOf(m.lines, (c: string) => byCode.get(c)), box, loading);
    if (plan.loads.length !== 1 || plan.rest.length) return [];
    const codes = Object.keys(m.lines);
    const placed = plan.loads[0].placed.map((b: any) => ({ ...b, id: b.t.id }));
    const [cartons] = label([placed], (id: string) => palette[codes.indexOf(id) % palette.length], (id: string) => byCode.get(id)!.no);
    const n = list.reduce((s, l) => s + l.qty, 0);
    return [{
      id: m.id, name: m.name, list, box, cartons: cartons.length, pieces: n, length: plan.loads[0].len / 1000,
      svg: drawContainer(cartons, box, loading, { title: `${box.name} container with ${cartons.length} cartons, each with its own code` }),
    }];
  });
}
