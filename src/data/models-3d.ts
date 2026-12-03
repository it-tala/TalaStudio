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
  // Beechwood, from the team's .blend files (Drive folder BEECHWOOD), bar pulls in dark bronze over the milled pocket
  'BW-103': 'bw-103.glb', // Night Table
  'BW-104': 'bw-104.glb', // 6 Drawer Dresser
  'BW-105': 'bw-105.glb', // Tall Boy
  'BW-106': 'bw-106.glb', // Mirror
  'BW-102': 'bw-102.glb', // Queen Bed (STANDARD CODE BW-102); King has no model of its own yet
  'BW-301': 'bw-301.glb', // Dining Table
  'BW-316': 'bw-316.glb', // Dining Chair
  'BW-319': 'bw-319.glb', // Buffet (STANDARD CODE BW-319)
  'BW-901': 'bw-901.glb', // Dining Mirror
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
