// 3D models for the item viewer: an item whose STANDARD CODE is listed here opens on a 3D slide (rotate, zoom) before
// its photos. The GLB files sit in public/3d/models; every wood part uses the material TS_WOOD, so one set of wood
// textures (public/3d/tex) serves every model. The viewer swaps that texture when a wood swatch is picked.
// Built from the team's models (Doheny from the shop drawings, the others from their .blend files), 3 Dec 2026.
// A model with no wood (the Zuma mirror) shows no swatches.

// Item code (WEBSITE TRACKER, STANDARD CODE) -> GLB file
export const MODELS_3D: Record<string, string> = {
  'DH-103': 'dh-103.glb', // Night Table
  'DH-104': 'dh-104.glb', // 6 Drawer Dresser
  'DH-105': 'dh-105.glb', // Tall Boy
  'DH-106': 'dh-106.glb', // Mirror
  'DH-209': 'dh-209.glb', // Coffee Table
  'DH-210': 'dh-210.glb', // Side Table
  'DH-211': 'dh-211.glb', // Console Table
  'DH-213': 'dh-213.glb', // TV Console
  'PA-103': 'pa-103.glb', // Night Table
  'PA-104': 'pa-104.glb', // 6 Drawer Dresser
  'PA-105': 'pa-105.glb', // Tall Boy
  'PA-102': 'pa-102.glb', // Queen Bed
  'PA-106': 'pa-106.glb', // Mirror (from the BOM PA-106 R01 until Palisades_Mirror_Plester.blend is in reach)
  'ZA-104': 'za-104.glb', // 6 Drawer Dresser
  'ZA-105': 'za-105.glb', // Tall Boy
  'BW-103': 'bw-103.glb', // Night Table
  // From the approved .blend files in the Supabase catalog (product.asset_versions), 3 Dec 2026
  // Beechwood: the Beechwood session's models (branch feature/3d-beechwood: bar pull over a milled pocket, dark bronze)
  'BW-102': 'bw-102.glb', // Queen Bed
  'BW-104': 'bw-104.glb', // 6 Drawer Dresser
  'BW-105': 'bw-105.glb', // Tall Boy
  'BW-106': 'bw-106.glb', // Mirror
  'BW-301': 'bw-301.glb', // Dining Table
  'BW-316': 'bw-316.glb', // Dining Chair
  'BW-319': 'bw-319.glb', // Buffet
  'BW-901': 'bw-901.glb', // Dining Mirror
  'ZA-106': 'za-106.glb', // Mirror (Venetian glass)
  'ZA-901': 'za-106.glb', // Dining Mirror: the same mirror
  'ZA-209': 'za-209.glb', // Coffee Table
  'ZA-210': 'za-210.glb', // Side Table
  'ZA-301': 'za-301.glb', // Dining Table
  'ZA-319': 'za-319.glb', // Buffet
  // From the files linked in the WEBSITE TRACKER BLEND column
  'ZA-102': 'za-102.glb', // Queen Bed (Zuma_Bed.blend)
  'ZA-316': 'za-316.glb', // Dining Chair (Zuma_Dining_Chair.blend)
  'CA-201': 'ca-201.glb', // Sofa (rounder body, two accent pillows)
  'CA-210': 'ca-210.glb', // Side Table (oval, rattan shelf; the team's newer file)
  // All remaining items, from the team's .blend files staged from the office PC (3-4 Dec 2026). King beds are the
  // Queen model widened to the King width (same headboard design, the middle stretched).
  'DH-101': 'dh-101.glb', // King Bed (from DH-102, widened)
  'DH-102': 'dh-102.glb', // Queen Bed
  'DH-107': 'dh-107.glb', // Desk: the team's Doheny_LampTable.blend (user's choice, 3 Dec 2026)
  'DH-201': 'dh-201.glb', // Sofa
  'DH-205': 'dh-205.glb', // Armchair
  'ZA-101': 'za-101.glb', // King Bed (from ZA-102, widened)
  'ZA-201': 'za-201.glb', // Sofa
  'ZA-205': 'za-205.glb', // Armchair
  'CA-101': 'ca-101.glb', // King Bed (from CA-102, widened)
  'CA-102': 'ca-102.glb', // Queen Bed
  'CA-103': 'ca-103.glb', // Night Table
  'CA-104': 'ca-104.glb', // 6 Drawer Dresser
  'CA-105': 'ca-105.glb', // Tall Boy
  'CA-106': 'ca-106.glb', // Mirror
  'CA-205': 'ca-205.glb', // Armchair
  'CA-209': 'ca-209.glb', // Coffee Table
  'CA-213': 'ca-213.glb', // Console Table
  'CA-215': 'ca-215.glb', // Armoire
  'PA-101': 'pa-101.glb', // King Bed (from PA-102, widened)
  'BW-101': 'bw-101.glb', // King Bed (from BW-102, widened)
};

// Fabric swatches in the 3D viewer: every fabric of the TS FABRIC SCHEDULE tab (user, 4 Dec 2026: "ambil semuanya yang
// ada di sheet"), read at each build by scripts/sync-content.mjs into content.json (fabrics) and handed to the viewer
// by ItemCatalog. FABRIC_3D below is the same list as of 4 Dec 2026, used only when content.json has none.
// Shown beside the woods on every model whose fabric parts carry a shared fabric texture (sofas, armchairs, upholstered
// headboards, the Zuma dining chair). A swatch recolours every fabric part (TS_FABRIC, _B/_C, TS_ACCENT pillows);
// bedding and leather keep theirs. kind = the shared texture it takes, from the sheet's Observed texture: bouclé ->
// fabric (loop pile), velvet/suede/velour -> suede (fine brushed nap), any weave/linen/chenille -> weave.
export type FabricKind = 'fabric' | 'weave' | 'suede';
export type Fabric3D = { slug: string; label: string; color: string; kind: FabricKind };
export const fabricKind = (texture: string): FabricKind =>
  /boucl/i.test(texture) ? 'fabric' : /velvet|suede|velour/i.test(texture) ? 'suede' : 'weave';
export const fabricsOf = (rows: { code: string; name: string; color: string; texture: string }[]): Fabric3D[] =>
  rows.map((r) => ({ slug: r.code.toLowerCase(), label: `${r.name} (${r.code})`, color: r.color, kind: fabricKind(r.texture) }));
export const FABRIC_3D: Fabric3D[] = fabricsOf([
  { code: 'DC-F01', name: 'Olive-taupe green', color: '#6e5f48', texture: 'Short-pile velvet / suede-touch' },
  { code: 'DC-F02', name: 'Sandstone', color: '#af785f', texture: 'Textured slub weave (linen look)' },
  { code: 'DC-F03', name: 'Cream / oatmeal', color: '#c9bdae', texture: 'Bouclé (loop pile)' },
  { code: 'DC-F04', name: 'Camel Sand', color: '#9d7e5e', texture: 'Bouclé (fine loop pile)' },
  { code: 'DC-F05', name: 'Mocha brown', color: '#8c715d', texture: 'Micro-suede / brushed' },
  { code: 'DC-F06', name: 'Mist Blue', color: '#a4aaab', texture: 'Chenille / soft melange weave' },
  { code: 'DC-F07', name: 'Navy / ink blue', color: '#2b313f', texture: 'Fine woven (slight melange)' },
]);

// Wood finish (the swatch's slug, see finishSlug) -> texture code in public/3d/tex: wood_<code>.jpg (2k) with
// wood_<code>_nrm_2k.jpg on sharp screens, wood_<code>_1k.jpg with wood_<code>_nrm_1k.jpg on small ones
export const WOOD_TEX: Record<string, string> = {
  'pacific-sand': 'PS',
  driftwood: 'DW',
  'smoked-oak': 'SO',
  ember: 'EM',
  'natural-oak': 'NO',
};

// Per-model view settings (4 Dec 2026, trial on the Doheny sofa and coffee table, user: "sofa cukup sampai belakang,
// tidak perlu 360; coffee table cukup depan sampai belakang"):
// - orbit: the camera's turn in degrees, [min, max] around the model, 0 = front; [-180, 0] goes from the front round the
//   left side (the lit side) to the back. Models not listed turn freely.
// - env: lighting, a file in public/3d/env. 'daylight' = warm window light from front-left like the team's product
//   renders (scripts/3d/make_daylight_hdr.py); the others keep the studio.
// - wood: the finish the 3D opens in when the item offers it (Natural Oak, matched to the team's renders).
// - room: a backdrop with wall and floor like the team's renders (public/3d/env/<room>.jpg, scripts/3d/make_room.py),
//   shown as a grounded skybox 1 m high, with the product's floor shadow baked in.
// - linkWood: finishes whose texture is loaded straight from a Poly Haven link (CC0, not stored on our site), e.g.
//   Natural Oak = oak_veneer_01 (https://polyhaven.com/a/oak_veneer_01). Falls back to /3d/tex if the link fails.
// - woods: extra finishes shown first in the 3D swatches (tex = a key of linkWood or of /3d/tex/wood_<tex>);
//   texDots: every swatch dot shows its texture, so dots match the 3D
export type View3D = {
  orbit?: [number, number]; env?: string; wood?: string; room?: string; linkWood?: Record<string, LinkTex>;
  woods?: { tex: string; label: string }[]; texDots?: boolean; finishes?: Record<string, Finish>;
  // Shadow strength: cast = the key light's shadow on the floor (opacity), blur = its edge softness, contact = the
  // darkening right under the item (model-viewer shadow-intensity). Defaults in viewer.ts.
  shadow?: { cast?: number; blur?: number; contact?: number };
  // A real sun in place of the shadow-only key light: towards the sun (right, up, front), colour (linear), power,
  // the viewer exposure that goes with it, and a multiplier on the wood's bump. Self-shadowing on.
  sun?: { dir: number[]; color: number[]; power: number; exposure: number; bump: number };
};
// Late-afternoon sun of the reference shots (DH-103 photo: warm light from the front right, long shadow to the left,
// the open shelf in shade under the top); tried on the pilot copy page and approved (user, 5 Dec 2026)
export const SUN_AFTERNOON = { dir: [0.72, 0.5, 0.62], color: [1.0, 0.84, 0.66], power: 4.4, exposure: 0.48, bump: 2.2 };
// URLs with {res} = 1k | 2k; tileM = metres per tile; rot = turn in radians so the grain runs along U, as in our own
// wood textures (the GLBs' UVs lay U along each part: rails, posts and stretchers), Poly Haven's oak runs along V
export type LinkTex = { col: string; nrm: string; tileM: number; rot?: number; local?: string }; // local: /3d/tex finish used if the link fails
// A finish made from another texture with a colour over it (tint, sRGB, multiplied), so a swatch can show the wood of
// the team's photos where no texture of ours has that colour. base = a linkWood key or a /3d/tex code.
// gain: linear multipliers on top (may exceed 1), where the photos' wood is lighter than the texture as our studio lights it
export type Finish = { base: string; tint?: string; gain?: number[] };
const PH = (id: string): LinkTex => ({
  col: `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/{res}/${id}/${id}_diff_{res}.jpg`,
  nrm: `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/{res}/${id}/${id}_nor_gl_{res}.jpg`,
  tileM: 1.8,
  rot: Math.PI / 2,
});
// The wood of each collection's product photos as its own swatch, shown first and opened by default (user, 4 Dec
// 2026: "tambah swatch warna foto"); the sheet's PS, DW, SO, EM follow. The tints were measured on the photos (the
// lit wood of each item's first shot) against the Doheny photos: tint = photo colour / Doheny photo colour, in linear
// light, applied over NO. NO_GAIN brings NO as our studio lights it to the Doheny photos (the 6 drawer dresser's front,
// photo #c59262), measured in a render of the studio; re-measured 5 Dec 2026 with the floor bounce (viewer BOUNCE).
const NO_GAIN = [1.45, 1.29, 1.07];
const PH_OAK = { OAK: { ...PH('oak_veneer_01'), local: 'NO' } }; // NO = our oak, the fallback if the link fails
const photoWood = (tex: string, label: string, finish: Finish): View3D => ({
  wood: tex, woods: [{ tex, label }], texDots: true, linkWood: PH_OAK, finishes: { [tex]: { gain: NO_GAIN, ...finish } },
});
// Natural Oak is our oak (NO) with the gain: Poly Haven's oak_veneer_01 is yellower, and brought to the photos it
// turned pink and flat (tried on the preview, 4 Dec 2026), so it is no longer used.
// All photo woods on the smooth, straight Pacific Sand grain (user, 5 Dec 2026: "implementasikan ke semua item
// collection", after the Doheny bed): NO's cathedral figure read busy and orange next to every collection's shots.
// Gains measured on a render of PS (with PS_FINISH's tint) against each collection's photo.
const SMOOTH = (gain: number[]): Finish => ({ base: 'PS', tint: '#e1c9b4', gain });
const OAK_VIEW = photoWood('OAK', 'Natural Oak', SMOOTH([1.15, 1.08, 1.0])); // honey oak: Calabasas tables, Beechwood dining
// By file name, first match wins
const COLLECTION_VIEW: [RegExp, View3D][] = [
  [/^ca-10[3-6]/, photoWood('AMBER', 'Amber Oak', SMOOTH([0.73, 0.46, 0.24]))], // Calabasas bedroom casegoods (photo #a26632)
  [/^bw-10/, photoWood('WALNUT', 'Walnut', { base: 'DW', tint: '#b18f84' })], // Beechwood bedroom
  [/^za-316/, { wood: 'DW' }], // Zuma dining chair: grey-washed wood in the photo = the sheet's Driftwood
  [/^za-/, photoWood('WARM', 'Warm Oak', SMOOTH([0.71, 0.48, 0.33]))], // Zuma (photo #9e6c44)
  // Palisades: no photo swatch; its photos are the sheet's Pacific Sand (captions say so), so it opens on PS (user, 5 Dec
  // 2026: our oak looked dirty next to the smooth pale reference)
  [/^pa-/, { texDots: true }],
  // Doheny: the photos' oak is smooth and straight-grained like Pacific Sand (their captions say Pacific Sand), a little
  // warmer; NO's cathedral figure read orange and busy next to the King Bed's shot (user, 5 Dec 2026)
  // Doheny under the afternoon sun (user, 5 Dec 2026: approved on the Night Table, "implementasikan ke semua item doheny");
  // the gain re-measured under it (the warm sun reads the oak more orange): DH-104 front against its photo #c59262
  [/^dh-/, { ...photoWood('OAK', 'Natural Oak', SMOOTH([1.27, 1.27, 1.34])), sun: SUN_AFTERNOON, shadow: { cast: 0.55, contact: 0.75 } }],
  [/^(ca|bw)-/, OAK_VIEW],
];
export const VIEW_3D: Record<string, View3D> = {
  // dh-201 Doheny Sofa turns by the seating rule (front to back); dh-209 Coffee Table 90° like the casegoods
};
// Pacific Sand as the photos show it: the Palisades night table's reference shot (Pacific Sand, neutral light) against a
// studio render of wood_PS, 5 Dec 2026. Our PS was pale and cool; the user found the first match still too pale ("bisa
// dibuat agak natural?"), so this is the variant whose fluted drawer and top match the photo (#ad865e / #be956c against
// #a4805e / #ba9772), chosen from four renders.
const PS_FINISH: Finish = { base: 'PS', tint: '#e1c9b4' };
export const viewOf = (src: string): View3D => {
  const f = src.split('/').pop() ?? '';
  const v: View3D = { ...(COLLECTION_VIEW.find(([re]) => re.test(f))?.[1] ?? {}), ...VIEW_3D[f] };
  return { ...v, finishes: { PS: PS_FINISH, ...v.finishes } };
};

export const modelUrl =(code: string | null | undefined) => (code && MODELS_3D[code] ? `/3d/models/${MODELS_3D[code]}` : undefined);

// Texture detail per model, so nothing looks pixelated at any screen size (4 Dec 2026). Generated by
// scripts/3d/tex-density.mjs from the GLBs: d = the lowest texture density on the model in texture pixels per metre,
// [phone set, sharp set]: the shared wood (1k / 2k at the viewer's 1.8 repeat), fabric (1k in the GLB / 2k swapped in),
// rattan and cord (1k in the GLB). The viewer stops zooming where one texture pixel would cover more than 1.5 screen
// pixels. fab = fabric materials and which shared 2k texture they take (public/3d/tex/<kind>_col_2k.jpg, _nrm_2k.jpg).
// Palisades now uses the shared tiled wood too (box UV per part, AO baked), like Doheny; the 4k atlases are gone.
export type Tex3D = { d: [number, number]; fab?: Record<string, 'fabric' | 'weave'> };
export const TEX_3D: Record<string, Tex3D> = {
  // @generated-tex-start
  'bw-101.glb': { d: [2656, 5312], fab: {TS_FABRIC: 'fabric'} }, // duvet: own sateen (beds_from_photos.mjs)
  'bw-102.glb': { d: [2718, 5435], fab: {TS_FABRIC: 'fabric'} }, // duvet: own sateen (beds_from_photos.mjs)
  'bw-103.glb': { d: [3351, 6702] },
  'bw-104.glb': { d: [3351, 6702] },
  'bw-105.glb': { d: [3351, 6702] },
  'bw-106.glb': { d: [3323, 6646] },
  'bw-301.glb': { d: [3351, 6703] },
  'bw-316.glb': { d: [3309, 4131] },
  'bw-319.glb': { d: [3351, 4780] },
  'bw-901.glb': { d: [3162, 6324] },
  'ca-101.glb': { d: [1743, 3188], fab: {TS_BEDDING_B: 'weave', TS_BEDDING_C: 'weave', TS_BEDDING: 'weave', TS_FABRIC_B: 'fabric', TS_FABRIC: 'fabric'} },
  'ca-102.glb': { d: [1763, 3232], fab: {TS_BEDDING_B: 'weave', TS_BEDDING_C: 'weave', TS_BEDDING: 'weave', TS_FABRIC_B: 'fabric', TS_FABRIC: 'fabric'} },
  'ca-103.glb': { d: [3351, 6703] },
  'ca-104.glb': { d: [3351, 6703] },
  'ca-105.glb': { d: [3351, 6703] },
  'ca-106.glb': { d: [3042, 6085] },
  'ca-201.glb': { d: [1842, 3683], fab: {TS_ACCENT: 'fabric', TS_FABRIC: 'fabric'} },
  'ca-205.glb': { d: [2032, 4064], fab: {TS_FABRIC: 'fabric'} },
  'ca-209.glb': { d: [3314, 5975] },
  'ca-210.glb': { d: [3117, 5975] },
  'ca-213.glb': { d: [3305, 6610] },
  'ca-215.glb': { d: [3202, 6404] },
  'dh-101.glb': { d: [1720, 3440], fab: {TS_BEDDING_B: 'weave', TS_FABRIC: 'fabric'} }, // duvet: own sateen (doheny_bed.mjs)
  'dh-102.glb': { d: [1882, 3765], fab: {TS_BEDDING_B: 'weave', TS_FABRIC: 'fabric'} }, // duvet: own sateen (doheny_bed.mjs)
  'dh-103.glb': { d: [3351, 6703] },
  'dh-104.glb': { d: [3351, 6703] },
  'dh-105.glb': { d: [3351, 6703] },
  'dh-106.glb': { d: [3351, 6703] },
  'dh-107.glb': { d: [3351, 6703] },
  'dh-201.glb': { d: [2010, 4020], fab: {TS_FABRIC: 'weave'} },
  'dh-205.glb': { d: [2016, 4033], fab: {TS_FABRIC: 'weave'} },
  'dh-209.glb': { d: [3343, 6686] },
  'dh-210.glb': { d: [3288, 6576] },
  'dh-211.glb': { d: [3351, 6703] },
  'dh-213.glb': { d: [3351, 6703] },
  'pa-101.glb': { d: [3301, 6603] },
  'pa-102.glb': { d: [3278, 6556] },
  'pa-103.glb': { d: [3351, 6702] },
  'pa-104.glb': { d: [3351, 6702] },
  'pa-105.glb': { d: [3351, 6702] },
  'pa-106.glb': { d: [3256, 6511] },
  'za-101.glb': { d: [1841, 3682], fab: {TS_FABRIC: 'fabric'} }, // duvet: own sateen (beds_from_photos.mjs)
  'za-102.glb': { d: [2036, 4072], fab: {TS_FABRIC: 'fabric'} }, // duvet: own sateen (beds_from_photos.mjs)
  'za-104.glb': { d: [3351, 6703] },
  'za-105.glb': { d: [3351, 6703] },
  'za-106.glb': { d: [6000, 6000] },
  'za-201.glb': { d: [1722, 3444], fab: {TS_FABRIC_B: 'weave', TS_FABRIC: 'weave'} },
  'za-205.glb': { d: [1722, 3444], fab: {TS_FABRIC_B: 'weave', TS_FABRIC: 'weave'} },
  'za-209.glb': { d: [3351, 6703] },
  'za-210.glb': { d: [3351, 6703] },
  'za-301.glb': { d: [3351, 6703] },
  'za-316.glb': { d: [2000, 3533], fab: {TS_FABRIC: 'weave'} },
  'za-319.glb': { d: [3351, 6703] },  // @generated-tex-end
};
export const texOf = (code: string | null | undefined) => {
  const f = code ? MODELS_3D[code] : undefined;
  return f && TEX_3D[f] ? JSON.stringify(TEX_3D[f]) : undefined;
};
