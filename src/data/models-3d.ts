// 3D models for the item viewer: an item whose STANDARD CODE is listed here opens on a 3D slide (rotate, zoom) before
// its photos. The GLB files sit in public/3d/models; every wood part uses the material TS_WOOD, so one set of wood
// textures (public/3d/tex) serves every model. The viewer swaps that texture when a wood swatch is picked.
// Built from the team's models (Doheny from the shop drawings, the others from their .blend files), 3 Dec 2026.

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
  'ZA-104': 'za-104.glb', // 6 Drawer Dresser
  'ZA-105': 'za-105.glb', // Tall Boy
  'BW-103': 'bw-103.glb', // Night Table
};

// Wood finish (the swatch's slug, see finishSlug) -> texture code in public/3d/tex (wood_<code>.jpg, wood_<code>_nrm.jpg,
// and _1k copies for phones)
export const WOOD_TEX: Record<string, string> = {
  'pacific-sand': 'PS',
  driftwood: 'DW',
  'smoked-oak': 'SO',
  ember: 'EM',
  'natural-oak': 'NO',
};

export const modelUrl = (code: string | null | undefined) => (code && MODELS_3D[code] ? `/3d/models/${MODELS_3D[code]}` : undefined);
