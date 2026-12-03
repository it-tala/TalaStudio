// Full-screen picture viewer, shared by the item catalog (every angle of one item) and the home hero (every item of a collection).
// Big square picture on top, its name and position, then a sideways strip of thumbnails. Styles: .cat-box in layout.css.
// A click on the top band of the picture (the strip the back arrow sits in) does what the back arrow does; below it, a click
// anywhere on the left or right half of the screen (on the picture or the dark space beside it) goes back or forward;
// the × on the picture's top-right corner (or Esc) closes it; the back arrow beside it also goes to the home page's collection card.
// A slide's own info and link (the home hero: each room shot names and links its own collection) replace the viewer's
// html: a page of text in place of a picture (the item's spec page, built by ItemCatalog from the sheet's data)
// model: a 3D model in place of a picture (the item's first slide when it has one, see src/data/models-3d.ts)
// tex: the model's texture density and fabric textures (TEX_3D in src/data/models-3d.ts), for the zoom limit and the 2k swap
export type Model3D = { src: string; woods: { tex: string; label: string; bg: string }[]; wood?: string; tex?: { d: [number, number]; fab?: Record<string, string> } };
export type ViewerSlide = { src: string; alt: string; bg?: string | null; name?: string; info?: string; link?: { href: string; text: string }; html?: string; model?: Model3D };
export type ViewerOptions = {
  slides: ViewerSlide[];
  title: string;                           // shown under the picture when a slide has no name of its own
  info?: string;                           // after the name, e.g. the finish or the collection
  text?: string;                           // a short description under the name (the item's line from the tracker)
  link?: { href: string; text: string };   // optional link under the picture
  opener?: HTMLElement | null;             // gets focus back on close
  start?: number;                          // the slide shown first (default the first)
};

import { followHint } from './hint';
import { best } from './picture';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}) => Object.assign(document.createElement(tag), props);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let box: HTMLDialogElement | null = null;
let current: ViewerOptions | null = null;
let shown = -1;

function build() {
  const d = el('dialog', { className: 'cat-box' });
  d.setAttribute('aria-label', 'Picture viewer');
  d.innerHTML = `
    <div class="cat-track" tabindex="0" aria-label="Pictures, scroll sideways"></div>
    <div class="cat-cap"><h3></h3><span class="cat-pos" aria-live="polite"></span><a class="cat-link" hidden></a></div>
    <p class="cat-desc" hidden></p>
    <div class="cat-thumbs" role="group" aria-label="All pictures"></div>
    <button type="button" class="cat-btn cat-prev" aria-label="Previous picture">‹</button>
    <button type="button" class="cat-btn cat-next" aria-label="Next picture">›</button>`;
  document.body.append(d);
  const track = d.querySelector<HTMLElement>('.cat-track')!;
  const at = () => Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
  const go = (i: number) => track.scrollTo({ left: i * track.clientWidth, behavior: still() ? 'auto' : 'smooth' });

  d.querySelector('.cat-prev')!.addEventListener('click', () => go(at() - 1));
  d.querySelector('.cat-next')!.addEventListener('click', () => go(at() + 1));
  track.addEventListener('scroll', () => sync(d), { passive: true });
  d.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(at() - 1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(at() + 1); }
  });
  d.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.cat-close')) return d.close();
    if (t.closest('.cat-back')) { d.close(); return toCollections(); }
    if (!t.closest('.cat-track') && t !== d) return;
    if (t.closest('.m3d')) return; // dragging or tapping the 3D model rotates it, it never turns the slide
    // Invisible buttons: the picture's top band goes back to the collection card, then the left half of the screen
    // goes back a picture, the right half forward
    const { clientX: x, clientY: y } = e as MouseEvent;
    if (inTop(y)) { d.close(); return toCollections(); }
    go(at() + (x < innerWidth / 2 ? -1 : 1));
  });
  // The top band: as tall as the picture's top quarter, from the top of the screen down
  const inTop = (y: number) => {
    const sq = track.children[at()]?.querySelector('.cat-sq')?.getBoundingClientRect();
    return !!sq && y < sq.top + sq.height / 4;
  };
  // The pointer shows which way a click goes (and nothing at either end)
  track.addEventListener('mousemove', (e) => {
    if ((e.target as HTMLElement).closest('.m3d')) return track.classList.remove('to-back', 'to-prev', 'to-next');
    const top = inTop(e.clientY);
    const back = e.clientX < innerWidth / 2;
    track.classList.toggle('to-back', top);
    track.classList.toggle('to-prev', !top && back && at() > 0);
    track.classList.toggle('to-next', !top && !back && at() < track.children.length - 1);
  });
  followHint(track, (e) => {
    if ((e.target as HTMLElement).closest('.m3d')) return '';
    if (inTop(e.clientY)) return 'Go back';
    if (e.clientX < innerWidth / 2) return at() > 0 ? 'Previous' : '';
    return at() < track.children.length - 1 ? 'Next' : '';
  }, d);
  // preventScroll: the back button scrolls to the collections, and the focus must not pull the page back to the opener
  d.addEventListener('close', () => { document.documentElement.style.overflow = ''; current?.opener?.focus({ preventScroll: true }); });
  (d as HTMLDialogElement & { go: typeof go }).go = go;
  return d;
}

// The back button lands on the home page's collection card (the room panel showing now, its card clear of the sticky
// header), not the top of the section; from any other page it goes to the home page's Collections section
function toCollections() {
  const target = document.querySelector('.room-panel:not([hidden]) .feat-card') ?? document.getElementById('collections');
  if (target) target.scrollIntoView({ block: 'start', behavior: still() ? 'auto' : 'smooth' });
  else location.href = '/#collections';
}

function sync(d: HTMLDialogElement) {
  if (!current) return;
  const track = d.querySelector<HTMLElement>('.cat-track')!;
  const thumbs = d.querySelector<HTMLElement>('.cat-thumbs')!;
  const prev = d.querySelector<HTMLButtonElement>('.cat-prev')!;
  const next = d.querySelector<HTMLButtonElement>('.cat-next')!;
  const n = track.children.length;
  const i = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
  prev.hidden = next.hidden = thumbs.hidden = n < 2;
  prev.disabled = i <= 0;
  next.disabled = i >= n - 1;
  if (i === shown) return;
  shown = i;
  const s = current.slides[i];
  d.querySelector('h3')!.textContent = s?.name ?? current.title;
  d.querySelector('.cat-pos')!.textContent = [s?.info ?? current.info, n > 1 ? `${i + 1} / ${n}` : ''].filter(Boolean).join(' · ');
  const own = s?.link ?? current.link;
  const link = d.querySelector<HTMLAnchorElement>('.cat-link')!;
  link.hidden = !own;
  if (own) { link.href = own.href; link.textContent = own.text; }
  [...thumbs.children].forEach((t, j) => {
    t.classList.toggle('on', j === i);
    if (j === i) { t.setAttribute('aria-current', 'true'); t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    else t.removeAttribute('aria-current');
  });
}

export function openViewer(opts: ViewerOptions) {
  box ??= build();
  const d = box;
  current = opts;
  const track = d.querySelector<HTMLElement>('.cat-track')!;
  const thumbs = d.querySelector<HTMLElement>('.cat-thumbs')!;
  const link = d.querySelector<HTMLAnchorElement>('.cat-link')!;
  const go = (d as HTMLDialogElement & { go: (i: number) => void }).go;

  track.replaceChildren(...opts.slides.map((s) => {
    const slide = el('div', { className: 'cat-slide' });
    // The spec page is a 1:1 page: it gets a square frame, not the 16:9 photo frame
    const square = el('div', { className: s.model ? 'cat-sq cat-3d' : s.html || /\/spec[^/]*$/i.test(s.src) ? 'cat-sq cat-spec' : 'cat-sq' });
    const img = s.model ? model3d(s.model, s.alt) : s.html ? el('div', { className: 'spec-wrap', innerHTML: s.html }) : el('img', { src: best(s.src), alt: s.alt });
    if (s.html) img.setAttribute('aria-label', s.alt);
    // A photo that is not 16:9 leaves black space at its sides or top and bottom (.cat-box .cat-sq)
    square.append(img);
    const back = el('button', { type: 'button', className: 'cat-back', ariaLabel: 'Back to main page' });
    back.dataset.tip = 'Go back';
    // A back arrow, no text (user, 5 Nov 2026); the label is for screen readers
    back.innerHTML = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>';
    // × only closes the viewer; the arrow beside it closes it and goes back to the collection card
    const close = el('button', { type: 'button', className: 'cat-close', ariaLabel: 'Close' });
    close.innerHTML = '<span aria-hidden="true">×</span>';
    close.dataset.tip = 'Close';
    square.append(back, close);
    slide.append(square);
    return slide;
  }));
  thumbs.replaceChildren(...opts.slides.map((s, i) => {
    const t = el('button', { type: 'button', ariaLabel: `Show ${s.name ?? (s.model ? '3D model' : s.html ? 'specification' : `picture ${i + 1}`)}` });
    // The spec page's and the 3D model's thumbnails: the front photo, labelled
    if (s.src) t.append(el('img', { src: best(s.src), alt: '' }));
    if (s.html) { t.classList.add('cat-thumb-spec'); t.append(el('span', { textContent: 'Spec' })); }
    if (s.model) { t.classList.add('cat-thumb-spec'); t.append(el('span', { textContent: '3D' })); }
    t.addEventListener('click', () => go(i));
    return t;
  }));
  const desc = d.querySelector<HTMLElement>('.cat-desc')!;
  desc.hidden = !opts.text;
  desc.textContent = opts.text ?? '';
  link.hidden = !opts.link;
  if (opts.link) { link.href = opts.link.href; link.textContent = opts.link.text; }
  // A link to a spot on this page closes the viewer first, so the page can scroll there
  link.onclick = opts.link?.href.startsWith('#') ? () => d.close() : null;

  shown = -1;
  d.showModal();
  document.documentElement.style.overflow = 'hidden';
  track.scrollLeft = (opts.start ?? 0) * track.clientWidth;
  sync(d);
}

// The 3D slide: <model-viewer> (loaded the first time a 3D slide opens, about 1 MB) with the item's wood swatches in
// the bottom-left corner. Free orbit, zoom close enough to see the grain. Every model's wood is the material TS_WOOD:
// picking a swatch swaps its colour and normal textures.
// Sharp at every screen size (4 Dec 2026): the texture set follows the slide's size in device pixels (2k wood and
// fabric from 900 device pixels up, 1k below), and zoom stops where one texture pixel would cover more than
// MAX_MAG screen pixels, never closer than the model's own outline (the camera does not go inside it).
type MV = HTMLElement & {
  model?: { materials: Mat[] }; createTexture(url: string): Promise<unknown>;
  getDimensions(): { x: number; y: number; z: number }; minCameraOrbit: string; getCameraOrbit(): { radius: number };
  minFieldOfView: string;
};
type Tex = { texture?: { sampler?: { setScale?(s: { u: number; v: number }): void } }; setTexture(t: unknown): void } | null;
type Mat = { name: string; normalTexture: Tex; pbrMetallicRoughness: { baseColorTexture: Tex; setBaseColorFactor(c: number[]): void; setRoughnessFactor(r: number): void } };

const WOOD_SCALE = 1.8; // texture repeats per UV unit: one tile is about 30 cm of wood, as in the Doheny renders
const WOOD_ROUGH = 0.7; // satin, not glossy (user, 2 Dec 2026)
const MIN_FOV = 14; // degrees, the narrowest view when zoomed in
const MAX_MAG = 1.5; // screen pixels per texture pixel at the closest zoom
const SHARP_PX = 900; // slide side in device pixels from which the 2k textures load
let mvLoad: Promise<unknown> | null = null;
const texCache = new Map<string, Promise<unknown>>();
const texOnce = (mv: MV, url: string) => { if (!texCache.has(url)) texCache.set(url, mv.createTexture(url)); return texCache.get(url)!; };

function model3d(m: Model3D, alt: string) {
  mvLoad ??= import('@google/model-viewer');
  const wrap = el('div', { className: 'm3d' });
  const mv = document.createElement('model-viewer') as MV;
  const attrs: Record<string, string> = {
    src: m.src, alt, 'camera-controls': '', 'touch-action': 'none', 'interaction-prompt': 'none', 'disable-pan': '',
    'camera-orbit': '-30deg 75deg auto', 'min-camera-orbit': 'auto 10deg auto', 'max-camera-orbit': 'auto 95deg auto',
    'min-field-of-view': `${MIN_FOV}deg`, 'interpolation-decay': '120', 'tone-mapping': 'neutral', 'environment-image': 'neutral',
    exposure: '0.95', 'shadow-intensity': '1', 'shadow-softness': '0.85', loading: 'eager',
  };
  for (const [k, v] of Object.entries(attrs)) mv.setAttribute(k, v);
  let wood = m.wood ?? m.woods[0]?.tex;
  const devPx = () => Math.min(mv.clientWidth || innerWidth, mv.clientHeight || innerHeight) * (devicePixelRatio || 1);
  let sharp = false; // set on load from the slide's real size
  const apply = async () => {
    const mat = mv.model?.materials.find((x) => x.name === 'TS_WOOD');
    if (!mat || !wood) return;
    const f = wood;
    const [c, n] = await Promise.all(sharp
      ? [texOnce(mv, `/3d/tex/wood_${f}.jpg`), texOnce(mv, `/3d/tex/wood_${f}_nrm_2k.jpg`)]
      : [texOnce(mv, `/3d/tex/wood_${f}_1k.jpg`), texOnce(mv, `/3d/tex/wood_${f}_nrm_1k.jpg`)]);
    if (f !== wood) return; // another swatch was picked meanwhile
    mat.pbrMetallicRoughness.baseColorTexture?.setTexture(c);
    mat.normalTexture?.setTexture(n);
    for (const ti of [mat.pbrMetallicRoughness.baseColorTexture, mat.normalTexture]) ti?.texture?.sampler?.setScale?.({ u: WOOD_SCALE, v: WOOD_SCALE });
    mat.pbrMetallicRoughness.setBaseColorFactor([1, 1, 1, 1]);
    mat.pbrMetallicRoughness.setRoughnessFactor(WOOD_ROUGH);
  };
  // Fabric: the GLB carries 1k; sharp screens get the 2k copy of the same weave (same UVs, same colour factor)
  const fabrics = async () => {
    if (!sharp || !m.tex?.fab) return;
    await Promise.all(Object.entries(m.tex.fab).map(async ([name, kind]) => {
      const mat = mv.model?.materials.find((x) => x.name === name);
      if (!mat) return;
      const [c, n] = await Promise.all([texOnce(mv, `/3d/tex/${kind}_col_2k.jpg`), texOnce(mv, `/3d/tex/${kind}_nrm_2k.jpg`)]);
      mat.pbrMetallicRoughness.baseColorTexture?.setTexture(c);
      mat.normalTexture?.setTexture(n);
    }));
  };
  // Closest zoom: the model's outline (half its widest horizontal diagonal, or half its height seen from above) plus
  // the distance at which the coarsest texture still has a pixel for every MAX_MAG screen pixels at MIN_FOV
  let start = 0;
  const limitZoom = () => {
    const d = mv.getDimensions();
    const outline = Math.max(Math.hypot(d.x, d.z), d.y) / 2;
    const dens = m.tex?.d[sharp ? 1 : 0] ?? (sharp ? 6000 : 3000);
    const hPx = (mv.clientHeight || innerHeight) * (devicePixelRatio || 1);
    const sharpGap = hPx / (MAX_MAG * dens * 2 * Math.tan((MIN_FOV / 2) * Math.PI / 180));
    start ||= mv.getCameraOrbit().radius;
    const r = Math.min(outline + sharpGap, start * 0.9);
    mv.minCameraOrbit = `auto 10deg ${r.toFixed(3)}m`;
  };
  mv.addEventListener('load', () => {
    sharp = devPx() >= SHARP_PX;
    limitZoom();
    if (!mv.model?.materials.some((x) => x.name === 'TS_WOOD')) wrap.querySelector('.m3d-sw')?.remove();
    Promise.all([apply(), fabrics()]).then(() => wrap.classList.add('ready'));
  });
  // A turned phone or a resized window: the zoom limit follows the new size (the texture set stays)
  const ro = new ResizeObserver(() => { if (mv.model) limitZoom(); });
  ro.observe(mv);
  wrap.append(mv);
  if (m.woods.length > 1) {
    const sw = el('div', { className: 'm3d-sw' });
    sw.setAttribute('role', 'group');
    sw.setAttribute('aria-label', 'Wood');
    for (const w of m.woods) {
      const b = el('button', { type: 'button', title: w.label, ariaLabel: w.label });
      b.style.setProperty('--sw', w.bg);
      b.setAttribute('aria-pressed', String(w.tex === wood));
      b.addEventListener('click', () => {
        wood = w.tex;
        sw.querySelectorAll('button').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
        apply();
      });
      sw.append(b);
    }
    wrap.append(sw);
  }
  return wrap;
}
