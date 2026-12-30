// A 3D view in the picture viewer: the 31 renders of one item (61 for a half turn) in one frame, turned by dragging sideways (mouse or finger)
// or with the slider under it (keyboard). Every render exists at 480 and 1440 px. The small ones come first (about 10 KB
// each, so the whole turn works after a moment, also far from the bucket), then the large ones replace them, from the
// middle outwards. Nothing is loaded before the slide is opened; with "save data" on, only the small ones are.
export type Spin = { el: HTMLElement; open: () => void };

const AT_ONCE = 6;

// The front (the middle) first, then ever finer steps between
const order = (n: number) => {
  const mid = Math.floor(n / 2);
  const out = [mid];
  for (let step = 8; step >= 1; step /= 2) for (let i = mid % step; i < n; i += step) if (!out.includes(i)) out.push(i);
  return out;
};

// bases: the renders' addresses without the width, in turning order. name: for the labels.
export function spinView(bases: string[], name: string): Spin {
  const n = bases.length;
  const mid = Math.floor(n / 2);
  const el = document.createElement('div');
  el.className = 'cat-spin';
  el.innerHTML = `<canvas role="img" width="16" height="9"></canvas><span class="cat-spin-msg" role="status">Loading the 3D view…</span>
    <input type="range" min="0" max="${n - 1}" step="1" value="${mid}">`;
  const canvas = el.querySelector('canvas')!;
  const msg = el.querySelector<HTMLElement>('.cat-spin-msg')!;
  const slider = el.querySelector('input')!;
  canvas.setAttribute('aria-label', `${name}, 3D view`);
  slider.setAttribute('aria-label', `Turn ${name}`);

  const small: (HTMLImageElement | undefined)[] = [];
  const large: (HTMLImageElement | undefined)[] = [];
  let at = mid;
  let opened = false;

  const draw = () => {
    // The nearest render that is there, the large one of it when that has come in
    let best = -1;
    for (let i = 0; i < n; i++) if ((small[i] || large[i]) && (best < 0 || Math.abs(i - at) < Math.abs(best - at))) best = i;
    const img = large[best] ?? small[best];
    if (!img) return;
    // The canvas keeps one size, so the picture does not jump when a large render follows a small one
    const w = Math.min(1440, Math.round(el.clientWidth * Math.min(devicePixelRatio, 2)) || 1440);
    const h = Math.round(w * img.naturalHeight / img.naturalWidth);
    if (Math.abs(canvas.width - w) > 2 || Math.abs(canvas.height - h) > 2) { canvas.width = w; canvas.height = h; }
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  };
  const say = () => {
    const deg = (at - mid) * 3; // one render every 3 degrees
    slider.setAttribute('aria-valuetext', deg === 0 ? 'front' : `${Math.abs(deg)}° to the ${deg < 0 ? 'right' : 'left'}`);
  };
  const turn = (i: number) => {
    const to = Math.max(0, Math.min(n - 1, Math.round(i)));
    if (to === at) return;
    at = to;
    slider.value = String(n - 1 - at); // the slider to the right turns the front to the right, as dragging does
    say();
    draw();
  };
  say();

  const load = async (into: (HTMLImageElement | undefined)[], width: number) => {
    const queue = order(n);
    const next = async (): Promise<void> => {
      const i = queue.shift();
      if (i === undefined) return;
      const img = new Image();
      img.src = `${bases[i]}${width}.webp`;
      try { await img.decode(); into[i] = img; msg.hidden = true; draw(); } catch { /* the nearest render stands in */ }
      return next();
    };
    await Promise.all(Array.from({ length: AT_ONCE }, next));
  };
  const open = async () => {
    if (opened) return draw();
    opened = true;
    await load(small, 480);
    if (!small.some(Boolean)) { opened = false; msg.hidden = false; msg.textContent = 'The 3D view could not be loaded. Please try again later.'; return; }
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!saving) await load(large, 1440);
  };

  let drag: { x: number; from: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    drag = { x: e.clientX, from: at };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => { if (drag) turn(drag.from - ((e.clientX - drag.x) / el.clientWidth) * n * 1.2); });
  const drop = () => { drag = null; };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);
  slider.addEventListener('input', () => turn(n - 1 - Number(slider.value)));
  return { el, open: () => void open() };
}
