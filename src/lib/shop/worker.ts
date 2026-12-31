// Places the cartons off the page's own thread, so the page stays quick while a large load is worked out
import { planAll } from './pack.mjs';
self.onmessage = (e: MessageEvent) => {
  const { id, types, box, rule } = e.data;
  self.postMessage({ id, plan: slim(planAll(types, box, rule)) });
};
type Placed = { x: number; y: number; z: number; l: number; w: number; h: number; t: { id: string; kg: number; no: number } };
const slim = (p: { loads: { placed: Placed[]; len: number }[]; rest: { id: string; n: number }[] }) => ({
  loads: p.loads.map((l) => ({ len: l.len, placed: l.placed.map(({ x, y, z, l: a, w, h, t }) => ({ x, y, z, l: a, w, h, id: t.id, kg: t.kg, no: t.no })) })),
  rest: p.rest.map(({ id, n }) => ({ id, n })),
});
