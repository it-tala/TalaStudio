// Full-screen picture viewer, shared by the item catalog (every angle of one item) and the home hero (every item of a collection).
// Big square picture on top, its name and position, then a sideways strip of thumbnails. Styles: .cat-box in layout.css.
// A click on the top band of the picture (the strip the back arrow sits in) does what the back arrow does; below it, a click
// anywhere on the left or right half of the screen (on the picture or the dark space beside it) goes back or forward;
// the × on the picture's top-right corner (or Esc) closes it; the back arrow beside it also goes to the home page's collection card.
// A slide's own info and link (the home hero: each room shot names and links its own collection) replace the viewer's
// html: a page of text in place of a picture (the item's spec page, built by ItemCatalog from the sheet's data)
// model: a 3D model in place of a picture (the item's first slide when it has one, see src/data/models-3d.ts)
// tex: the model's texture density and fabric textures (TEX_3D in src/data/models-3d.ts), for the zoom limit and the 2k swap
import { FABRIC_3D, viewOf, type Fabric3D, type Finish, type View3D } from '../data/models-3d';
export type Model3D = { src: string; woods: { tex: string; label: string; bg: string }[]; wood?: string; woodChosen?: boolean; tex?: { d: [number, number]; fab?: Record<string, string> }; fabrics?: Fabric3D[] };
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
type Tex = { texture?: { sampler?: { setScale?(s: { u: number; v: number }): void; setRotation?(r: number | null): void } }; setTexture(t: unknown): void } | null;
type Mat = { name: string; normalTexture: Tex; sheenColorFactor?: number[]; setSheenColorFactor?(c: number[]): void; pbrMetallicRoughness: { baseColorTexture: Tex; baseColorFactor: number[]; setBaseColorFactor(c: number[]): void; setRoughnessFactor(r: number): void } };
// Mean linear brightness of the shared fabric textures, so a fabric swatch's colour lands on the model as on its dot
const FAB_MEAN: Record<string, number> = { fabric: 0.763, weave: 0.792, suede: 0.707 };
const linear = (hex: string) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
// Linear sRGB -> CIELAB (D65), for "which swatch is nearest the team's fabric"
const lab = ([r, g, b]: number[]) => {
  const xyz = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089];
  const [x, y, z] = xyz.map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const fabricFactor = (f: Fabric3D) => [...linear(f.color).map((c) => Math.min(1, c / FAB_MEAN[f.kind])), 1];

const WOOD_SCALE = 1.8; // texture repeats per UV unit: one tile is about 30 cm of wood, as in the Doheny renders
const EXPOSURE = 0.95;
// Linear luminance of each wood texture as seen (scripts: mean of wood_<f>_1k.jpg; OAK = Poly Haven oak_veneer_01)
const WOOD_LUM: Record<string, number> = { PS: 0.676, NO: 0.357, DW: 0.37, SO: 0.111, EM: 0.067, OAK: 0.23 };
const WOOD_TILE_M = 0.3; // metres of wood in one of our tiles at WOOD_SCALE (for linked textures of another size)
const WOOD_ROUGH = 0.7; // satin, not glossy (user, 2 Dec 2026)
const CAM_TH = 30, CAM_PHI = 76; // the camera opens 30° from the front on the lit side, slightly above
const PHI_MIN = 40, PHI_MAX = 88; // tilt: not over the top of the studio wall, not under the floor
const LENS_FOV = 27; // degrees: a 50 mm lens on full frame (vertical)
const MIN_FOV = 14; // degrees, the narrowest view when zoomed in
const MAX_MAG = 1.5; // screen pixels per texture pixel at the closest zoom
const SHARP_PX = 900; // slide side in device pixels from which the 2k textures load
// Studio lighting like the Blender renders (user, 4 Dec 2026): an HDR of a dark room lit by softboxes (key front-left,
// weak fill right, top and rim), made in Blender by scripts/3d/make_studio_hdr.py, 1 MB, fetched once. With the
// neutral tone mapping the finish colours stay true while the shapes get a lit side, a shadow side and soft gradients
// on the rounded edges; the ground shadow is a little tighter than before (softness 0.4).
let mvLoad: Promise<unknown> | null = null;
const texCache = new Map<string, Promise<unknown>>();
const texOnce = (mv: MV, url: string) => {
  if (!texCache.has(url)) { const p = mv.createTexture(url); p.catch(() => {}); texCache.set(url, p); } // a failed link is handled by the caller
  return texCache.get(url)!;
};

// The studio in 3D (user, 4 Dec 2026: "yang diputar itu kameranya ... studionya juga bergerak"): inside model-viewer's
// own three.js scene (same three copy as model-viewer), around the product:
// - a round room: warm plaster wall (cylinder seen from inside) and a light speckled concrete floor, Poly Haven CC0
//   textures by link (beige_wall_001, granular_concrete), so the room turns with the camera like a real studio;
// - the cast shadow of the team's renders: a directional light used only for its shadow (the studio HDR does the
//   lighting), the frame casting (glass not: it lets most light through), a shadow-only plane on the floor.
// The model only casts: receiving its own shadow map gave speckled acne inside boxes (user, night table).
const BOUNCE = 0.9; // floor bounce (HemisphereLight from below)
const KEY_DIR = [0.62, 0.78, 0.45]; // towards the key light: right, up, front (the HDR's key softbox)
const PH_TEX = (id: string) => `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${id}/${id}_diff_1k.jpg`;
const symOf = (o: object, name: string) => {
  for (let p: object | null = o; p; p = Object.getPrototypeOf(p)) {
    const s = Object.getOwnPropertySymbols(p).find((x) => x.description === name);
    if (s) return s;
  }
};
async function setupStudio(mv: MV, camRadius: number, sh: { cast?: number; blur?: number } = {}, sun?: View3D['sun']) {
  // @ts-expect-error three ships no types here; it is the copy model-viewer itself imports
  const T: any = await import('three');
  const sSym = symOf(mv, 'scene'), rSym = symOf(mv, 'renderer');
  if (!sSym || !rSym) return;
  const scene = (mv as unknown as Record<symbol, any>)[sSym], renderer = (mv as unknown as Record<symbol, any>)[rSym]?.threeRenderer;
  if (!scene?.isScene || !renderer || scene.userData.tsStudio) return;
  scene.userData.tsStudio = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const pivot = scene.children[0];
  const box = new T.Box3().setFromObject(pivot), size = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3());
  // With a sun the exposure drops; lift the room (and the mirrors' glow) by the same ratio so they keep their usual tone
  const roomGain = sun ? EXPOSURE / sun.exposure : 1;
  pivot.traverse((o: any) => {
    if (!o.isMesh) return;
    if (sun && /GLASS/.test(o.material?.name ?? '') && o.material.emissive && !o.material.userData.tsGlow) { o.material.emissive.multiplyScalar(roomGain); o.material.userData.tsGlow = true; }
    o.castShadow = !/GLASS/i.test(o.material?.name ?? '');
    o.receiveShadow = !!sun; // with a sun the top shades the open shelf; the soft key alone left acne, so off there
    const m = o.material;
    if (sun && m?.name === 'TS_WOOD' && m.normalScale && !m.userData.tsBump) { m.normalScale.multiplyScalar(sun.bump); m.userData.tsBump = true; }
  });
  const y0 = box.min.y;
  // cast shadow
  const span = Math.max(size.x, size.y, size.z) * 1.6;
  const light = sun ? new T.DirectionalLight(new T.Color().setRGB(sun.color[0], sun.color[1], sun.color[2]), sun.power) : new T.DirectionalLight(0xffffff, 0.0001);
  const dir = new T.Vector3(...(sun?.dir ?? KEY_DIR)).normalize();
  light.position.set(c.x + dir.x * span * 2, y0 + dir.y * span * 2, c.z + dir.z * span * 2);
  light.target.position.set(c.x, y0, c.z);
  light.castShadow = true;
  light.shadow.mapSize.set(sun ? 4096 : 2048, sun ? 4096 : 2048);
  light.shadow.radius = sh.blur ?? (sun ? 2.5 : 9); // softbox: soft edges; sun: crisp with a little softness
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = sun ? 0.012 : 0.01;
  Object.assign(light.shadow.camera, { left: -span * 1.5, right: span * 1.5, top: span * 1.5, bottom: -span * 1.5, near: 0.01, far: span * 6 });
  light.shadow.camera.updateProjectionMatrix();
  const shadow = new T.Mesh(new T.PlaneGeometry(span * 8, span * 8), new T.ShadowMaterial({ opacity: sh.cast ?? 0.26 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(c.x, y0 + 0.001, c.z);
  shadow.receiveShadow = true;
  // the room: radius past the farthest the camera may go, wall height to clear the view
  const R = camRadius * 1.5 + Math.max(size.x, size.z), H = R * 0.9;
  const loader = new T.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const aniso = renderer.capabilities.getMaxAnisotropy?.() ?? 4;
  // Studio surface: the Poly Haven texture only as detail around a flat colour (the renders' light floor and warm-grey
  // wall): colour = flat x mix(1, texel / texture mean, amount). Until the link loads, or if it fails: the flat colour.
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const meanOf = (img: CanvasImageSource) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 32;
    const g = cv.getContext('2d')!; g.drawImage(img, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data, m = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += lin(d[i + k] / 255);
    return m.map((v) => Math.max(v / (d.length / 4), 0.02));
  };
  const surface = (id: string, tileM: number, w: number, h: number, flat0: number[], amount: number, extra: object = {}) => {
    const flat = flat0.map((v) => v * roomGain);
    const mat: any = new T.MeshBasicMaterial(extra);
    mat.color.setRGB(flat[0], flat[1], flat[2]);
    loader.load(PH_TEX(id), (t: any) => {
      Object.assign(t, { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, anisotropy: aniso, colorSpace: T.SRGBColorSpace });
      t.repeat.set(w / tileM, h / tileM);
      let mean = [0.5, 0.5, 0.5];
      try { mean = meanOf(t.image); } catch { /* keep the guess */ }
      mat.map = t;
      mat.color.setRGB(1, 1, 1);
      mat.onBeforeCompile = (sh: any) => {
        sh.uniforms.uFlat = { value: flat }; sh.uniforms.uMean = { value: mean }; sh.uniforms.uAmt = { value: amount };
        sh.fragmentShader = 'uniform vec3 uFlat; uniform vec3 uMean; uniform float uAmt;\n' + sh.fragmentShader.replace('#include <map_fragment>',
          '#ifdef USE_MAP\n  vec4 texel = texture2D( map, vMapUv );\n  diffuseColor.rgb *= mix( uFlat, uFlat * texel.rgb / uMean, uAmt );\n#endif');
      };
      mat.customProgramCacheKey = () => `ts-studio-${id}`;
      mat.needsUpdate = true;
      scene.queueRender?.();
    });
    return mat;
  };
  // floor: speckled concrete, light grey, 0.75 m a tile, specks kept soft
  const floor = new T.Mesh(new T.CircleGeometry(R, 96), surface('granular_concrete', 0.75, 2 * R, 2 * R, [0.70, 0.69, 0.665], 0.4));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(c.x, y0 - 0.0005, c.z);
  // wall: warm-grey plaster, 1.6 m a tile
  const wall = new T.Mesh(new T.CylinderGeometry(R, R, H, 128, 1, true),
    surface('beige_wall_001', 1.6, 2 * Math.PI * R, H, [0.60, 0.555, 0.52], 0.5, { side: T.BackSide }));
  wall.position.set(c.x, y0 + H / 2 - 0.001, c.z);
  // Light bounced off the floor: lights what faces down or sideways (a shelf's ceiling, the inside of an open cabinet),
  // as the studio floor does in the renders; nothing from above, so tops keep the HDR's light (user, 5 Dec 2026)
  const bounce = new T.HemisphereLight(0x000000, new T.Color().setRGB(0.70, 0.69, 0.665), BOUNCE);
  scene.add(light, light.target, floor, wall, shadow, bounce);
  // model-viewer sets the camera's far plane from the model's framing (about twice the farthest zoom), which cuts off
  // the far side of the room: keep it past the room whenever model-viewer updates the projection
  const cam = scene.camera, far = (camRadius + R) * 1.15;
  if (cam?.updateProjectionMatrix && !cam.userData.tsFar) {
    cam.userData.tsFar = true;
    const update = cam.updateProjectionMatrix.bind(cam);
    cam.updateProjectionMatrix = () => { if (cam.far < far) cam.far = far; update(); };
    cam.updateProjectionMatrix();
  }
  scene.queueRender?.();
}

function model3d(m: Model3D, alt: string) {
  mvLoad ??= import('@google/model-viewer');
  const wrap = el('div', { className: 'm3d' });
  const mv = document.createElement('model-viewer') as MV;
  // The turn (user, 4 Dec 2026): 90° (-45° to 45°) for every item but seating; sofas, armchairs and chairs turn from the
  // front round the lit (right) side to the back (180°). VIEW_3D orbit overrides for one model.
  const view = viewOf(m.src);
  const seat = /sofa|arm ?chair|chair|stool|bench/i.test(alt);
  const orbit = view.orbit ?? (seat ? [0, 180] : [-45, 45]);
  // The camera turns round the item, and the studio room (setupStudio) turns with it, as in a real studio
  const thMin = `${orbit[0]}deg`, thMax = `${orbit[1]}deg`;
  const attrs: Record<string, string> = {
    src: m.src, alt, 'camera-controls': '', 'touch-action': 'none', 'interaction-prompt': 'none', 'disable-pan': '',
    'camera-orbit': `${CAM_TH}deg ${CAM_PHI}deg auto`, 'field-of-view': `${LENS_FOV}deg`, 'min-camera-orbit': `${thMin} ${PHI_MIN}deg auto`, 'max-camera-orbit': `${thMax} ${PHI_MAX}deg auto`,
    'min-field-of-view': `${MIN_FOV}deg`, 'interpolation-decay': '120', 'tone-mapping': 'neutral',
    // The studio prompt (user, 4 Dec 2026): warm-grey sweep (CSS backdrop, .m3d model-viewer), product on the floor with
    // a soft contact shadow, one large soft key front-left high, gentle fill right, subtle top, neutral white balance
    // (studio_grey.hdr, scripts/3d/make_studio_grey_hdr.py); camera 30° from the front on the lit side, 50 mm. The light
    // comes from the front-right as in the team's renders, so setupStudio() throws the shadow to the left on the floor.
    'environment-image': `/3d/env/${view.env ?? 'studio_grey'}.hdr`,
    exposure: String(view.sun?.exposure ?? EXPOSURE), 'shadow-intensity': String(view.shadow?.contact ?? 0.6), 'shadow-softness': view.shadow ? '0.3' : '0.5', loading: 'eager',
  };
  // A wall-and-floor room behind the product, only where a model asks for it (VIEW_3D room)
  if (view.room) Object.assign(attrs, { 'skybox-image': `/3d/env/${view.room}.jpg`, 'skybox-height': '1m', 'shadow-intensity': '0' });
  for (const [k, v] of Object.entries(attrs)) mv.setAttribute(k, v);
  // The finish the 3D opens in: the one the visitor picked on the card; else the model's own default (VIEW_3D) when the
  // item offers it; else the card's default
  // Swatches: the model's own extra finishes first (VIEW_3D woods, e.g. the oak of the team's renders), then the item's.
  // With texDots each dot shows its real texture, so the dot matches what the 3D shows.
  // A finish over another texture (VIEW_3D finishes): its base texture with the tint multiplied in, on the model and dot
  const finishOf = (tex: string): Finish => view.finishes?.[tex] ?? { base: tex };
  const factorOf = (tex: string) => {
    const { tint, gain } = finishOf(tex), t = tint ? linear(tint) : [1, 1, 1];
    return t.map((v, i) => v * (gain?.[i] ?? 1));
  };
  const dotOf = (tex: string, bg: string) => {
    if (!view.texDots) return bg;
    const { base, tint } = finishOf(tex);
    const link = view.linkWood?.[base];
    const img = `url(${link ? link.col.replaceAll('{res}', '1k') : `/3d/tex/wood_${base}_1k.jpg`}) center / 500%`;
    return tint ? `linear-gradient(${tint}, ${tint}), ${img}` : img;
  };
  // A gain above 1 lightens the dot as it lightens the model
  const lumOf = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const dotFilter = (tex: string) => {
    const g = view.texDots ? finishOf(tex).gain : undefined;
    return g ? `brightness(${(lumOf(g) ** (1 / 2.2)).toFixed(2)})` : '';
  };
  const woods = [...(view.woods ?? []).map((w) => ({ ...w, bg: '' })), ...m.woods].map((w) => ({ ...w, bg: dotOf(w.tex, w.bg), filter: dotFilter(w.tex) }));
  const ownWood = view.wood && woods.some((w) => w.tex === view.wood) ? view.wood : undefined;
  let wood = (m.woodChosen ? m.wood : ownWood) ?? m.wood ?? woods[0]?.tex;
  // Mix and match can go very dark (Ember or Smoked Oak with Navy or Olive): lift the exposure as the picked wood and
  // fabric get darker, so a dark set still shows its grain and weave. Luminance = linear mean of each texture as seen.
  let fabLum: number | undefined; // the picked fabric's luminance as seen (undefined: no fabric)
  const relight = () => {
    const w = (WOOD_LUM[view.linkWood?.[finishOf(wood ?? '').base] ? 'OAK' : finishOf(wood ?? '').base] ?? 0.3) * lumOf(factorOf(wood ?? ''));
    const lum = fabLum === undefined ? w : 0.5 * w + 0.5 * fabLum;
    mv.setAttribute('exposure', ((view.sun?.exposure ?? EXPOSURE) * Math.min(1.4, Math.max(1, (0.3 / Math.max(lum, 0.02)) ** 0.25))).toFixed(3));
  };
  const devPx = () => Math.min(mv.clientWidth || innerWidth, mv.clientHeight || innerHeight) * (devicePixelRatio || 1);
  let sharp = false; // set on load from the slide's real size
  const apply = async () => {
    const mat = mv.model?.materials.find((x) => x.name === 'TS_WOOD');
    if (!mat || !wood) return;
    const f = wood;
    const { base } = finishOf(f);
    // A finish linked from Poly Haven (VIEW_3D linkWood): its tile is tileM metres, ours WOOD_TILE_M, so scale to match
    const link = view.linkWood?.[base];
    const lf = link?.local ?? base;
    const local = () => Promise.all(sharp
      ? [texOnce(mv, `/3d/tex/wood_${lf}.jpg`), texOnce(mv, `/3d/tex/wood_${lf}_nrm_2k.jpg`)]
      : [texOnce(mv, `/3d/tex/wood_${lf}_1k.jpg`), texOnce(mv, `/3d/tex/wood_${lf}_nrm_1k.jpg`)]);
    let scale = WOOD_SCALE, rot = 0, c, n;
    try {
      if (!link) throw 0;
      const res = sharp ? '2k' : '1k';
      [c, n] = await Promise.all([texOnce(mv, link.col.replaceAll('{res}', res)), texOnce(mv, link.nrm.replaceAll('{res}', res))]);
      scale = WOOD_SCALE * WOOD_TILE_M / link.tileM;
      rot = link.rot ?? 0;
    } catch { [c, n] = await local(); }
    if (f !== wood) return; // another swatch was picked meanwhile
    mat.pbrMetallicRoughness.baseColorTexture?.setTexture(c);
    mat.normalTexture?.setTexture(n);
    for (const ti of [mat.pbrMetallicRoughness.baseColorTexture, mat.normalTexture]) {
      ti?.texture?.sampler?.setScale?.({ u: scale, v: scale });
      ti?.texture?.sampler?.setRotation?.(rot || null);
    }
    relight();
    mat.pbrMetallicRoughness.setBaseColorFactor([...factorOf(f), 1]);
    mat.pbrMetallicRoughness.setRoughnessFactor(WOOD_ROUGH);
  };
  // Fabric: 1k on small screens, 2k on sharp ones, the same weave (same UVs, same colour factor)
  const fabTex = (kind: string) => Promise.all([texOnce(mv, `/3d/tex/${kind}_col_${sharp ? '2k' : '1k'}.jpg`), texOnce(mv, `/3d/tex/${kind}_nrm_${sharp ? '2k' : '1k'}.jpg`)]);
  // Always from public/3d/tex (1k or 2k), so phones get the same weave as big screens (the GLBs may embed an older one)
  const fabrics = async () => {
    if (!m.tex?.fab) return;
    await Promise.all(Object.entries(m.tex.fab).map(async ([name, kind]) => {
      const mat = mv.model?.materials.find((x) => x.name === name);
      if (!mat) return;
      const [c, n] = await fabTex(kind);
      mat.pbrMetallicRoughness.baseColorTexture?.setTexture(c);
      mat.normalTexture?.setTexture(n);
    }));
  };
  // Fabric swatches (FABRIC_3D): recolour every fabric part of the item, not only the main upholstery (user, 4 Dec
  // 2026: "kainnya semuanya"): TS_FABRIC, its _B/_C parts (pillows, bands) and TS_ACCENT pillows, each swapping linen for
  // bouclé (or back) when the swatch's kind differs. Bedding (sheets, duvet) and leather keep theirs: they are styling,
  // not the item's fabric. null = the team's own fabrics as exported; `own` is the swatch shown as picked for them.
  const FABRICS = m.fabrics?.length ? m.fabrics : FABRIC_3D; // the sheet's fabrics (TS FABRIC SCHEDULE)
  const FABRIC_PART = /^TS_(FABRIC(_[A-Z])?|ACCENT)$/;
  const fabParts = Object.entries(m.tex?.fab ?? {}).filter(([name]) => FABRIC_PART.test(name));
  const ownKind = m.tex?.fab?.TS_FABRIC ?? fabParts[0]?.[1];
  let fabric: string | null = null, own: string | null = null;
  const ownFactor = new Map<string, number[]>(), ownSheen = new Map<string, number[]>();
  const applyFabric = async () => {
    const pick = fabric, f = FABRICS.find((x) => x.slug === pick);
    await Promise.all(fabParts.map(async ([name, kind]) => {
      const mat = mv.model?.materials.find((x) => x.name === name);
      if (!mat) return;
      if (!ownFactor.has(name)) ownFactor.set(name, [...mat.pbrMetallicRoughness.baseColorFactor]);
      if (!ownSheen.has(name) && mat.sheenColorFactor) ownSheen.set(name, [...mat.sheenColorFactor]);
      const [c, n] = await fabTex(f?.kind ?? kind);
      if (pick !== fabric) return; // another swatch was picked meanwhile
      mat.pbrMetallicRoughness.baseColorTexture?.setTexture(c);
      mat.normalTexture?.setTexture(n);
      mat.pbrMetallicRoughness.setBaseColorFactor(f ? fabricFactor(f) : ownFactor.get(name)!);
      // The fabrics' sheen (KHR_materials_sheen) is white in the GLBs: fine on cream, but it greys a dark fabric where
      // the light falls. A swatch's sheen takes its own colour, as a real fabric's does.
      const sheen = f ? linear(f.color) : ownSheen.get(name);
      if (sheen && ownSheen.has(name)) mat.setSheenColorFactor?.(sheen);
    }));
    if (pick !== fabric) return;
    const mainKind = m.tex?.fab?.TS_FABRIC ?? fabParts[0]?.[1];
    const rgb = f ? linear(f.color) : (ownFactor.get('TS_FABRIC') ?? ownFactor.get(fabParts[0]?.[0] ?? ''))?.slice(0, 3).map((v) => v * (mainKind ? FAB_MEAN[mainKind] : 0.79));
    if (rgb) { fabLum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]; relight(); }
  };
  // The swatch nearest the team's fabric: same kind first, then the closest colour
  const nearestOwn = () => {
    const mat = mv.model?.materials.find((x) => x.name === (m.tex?.fab?.TS_FABRIC ? 'TS_FABRIC' : fabParts[0]?.[0]));
    if (!mat || !ownKind) return null;
    // Compare as seen (factor x the texture's mean, against the swatch's colour) in CIELAB, lightness at half weight
    // (as CMC 2:1: a darker beige is still a beige, not a grey); only the same texture kind (linen, bouclé, suede) counts
    const seen = lab(mat.pbrMetallicRoughness.baseColorFactor.slice(0, 3).map((v) => v * FAB_MEAN[ownKind]));
    const cost = (f: Fabric3D) => (f.kind === ownKind ? 0 : Infinity) + Math.hypot(...lab(linear(f.color)).map((v, i) => (v - seen[i]) * (i ? 1 : 0.5)));
    // Only a close match shows as picked: the sheet's fabrics need not include the one the team modelled with
    const best = [...FABRICS].sort((a, b) => cost(a) - cost(b))[0];
    return best && cost(best) < 10 ? best.slug : null;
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
    mv.minCameraOrbit = `${thMin} ${PHI_MIN}deg ${r.toFixed(3)}m`;
    mv.setAttribute('max-camera-orbit', `${thMax} ${PHI_MAX}deg ${(start * 1.35).toFixed(3)}m`); // stays inside the studio room
  };
  mv.addEventListener('load', () => {
    sharp = devPx() >= SHARP_PX;
    limitZoom();
    if (!view.room) setupStudio(mv, start * 1.35, view.shadow, view.sun).catch(() => {}); // the 3D studio room + cast shadow
    const has = (n: string) => mv.model?.materials.some((x) => x.name === n);
    if (!has('TS_WOOD')) wrap.querySelector('.m3d-g-wood')?.remove();
    if (!fabParts.some(([name]) => has(name))) wrap.querySelector('.m3d-g-fabric')?.remove();
    own = nearestOwn();
    wrap.querySelectorAll<HTMLButtonElement>('.m3d-g-fabric button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.fabric === own)));
    const fg = wrap.querySelector<HTMLElement>('.m3d-g-fabric');
    if (fg) showPick(fg);
    if (!wrap.querySelector('.m3d-g')) wrap.querySelector('.m3d-sw')?.remove();
    Promise.allSettled([apply(), fabrics()]).then(() => wrap.classList.add('ready')); // a failed texture must not hide the model
  });
  // A turned phone or a resized window: the zoom limit follows the new size (the texture set stays)
  const ro = new ResizeObserver(() => { if (mv.model) limitZoom(); });
  ro.observe(mv);
  wrap.append(mv);
  // Swatches in the bottom-left corner: woods, then (upholstered items) fabrics, split by a thin line as on the card
  const sw = el('div', { className: 'm3d-sw' });
  // Each group carries a small text label (user, 4 Dec 2026): "Wood  Natural Oak", "Fabric  Cream bouclé", the second
  // part being the picked swatch's name, updated on every pick
  const group = (kind: string, label: string) => {
    const g = el('span', { className: `m3d-g m3d-g-${kind}` });
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', label);
    const l = el('span', { className: 'm3d-l' });
    l.append(el('b', { textContent: label }), el('span', { className: 'm3d-v' }));
    const dots = el('span', { className: 'm3d-dots' });
    g.append(l, dots);
    sw.append(g);
    return g;
  };
  const showPick = (g: HTMLElement) => {
    const v = g.querySelector('.m3d-v');
    // no fabric swatch picked = the model's own upholstery, as in the team's render
    if (v) v.textContent = g.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.title ?? (g.classList.contains('m3d-g-fabric') ? 'Original' : '');
  };
  const button = (g: HTMLElement, label: string, bg: string, pressed: boolean, pick: () => void, filter = '') => {
    const b = el('button', { type: 'button', title: label, ariaLabel: label });
    b.style.setProperty('--sw', bg);
    if (filter) b.style.filter = filter;
    b.setAttribute('aria-pressed', String(pressed));
    b.addEventListener('click', () => {
      g.querySelectorAll('button').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      showPick(g);
      pick();
    });
    (g.querySelector('.m3d-dots') ?? g).append(b);
    if (pressed) showPick(g);
    return b;
  };
  if (woods.length > 1) {
    const g = group('wood', 'Wood');
    for (const w of woods) button(g, w.label, w.bg, w.tex === wood, () => { wood = w.tex; apply(); }, w.filter);
  }
  if (ownKind) {
    const g = group('fabric', 'Fabric');
    for (const f of FABRICS) button(g, f.label, f.color, false, () => { fabric = f.slug === own ? null : f.slug; applyFabric(); }).dataset.fabric = f.slug;
  }
  if (sw.children.length) wrap.append(sw);
  return wrap;
}
