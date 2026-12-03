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
  'PA-102': 'pa-102.glb', // Queen Bed (baked, see BAKED_3D)
  'PA-106': 'pa-106.glb', // Mirror (baked, see BAKED_3D)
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
  'PA-101': 'pa-101.glb', // King Bed (from PA-102, widened; baked, see BAKED_3D)
  'BW-101': 'bw-101.glb', // King Bed (from BW-102, widened)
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

// Baked models (Palisades): the team's wood shader is baked into one texture atlas per item (the grain follows each part
// as in Blender), so a finish swaps that whole atlas instead of the shared tiled texture:
// public/3d/tex/<prefix>_<FINISH>_<1k|2k|4k>.jpg and <prefix>_nrm_<2k|4k>.jpg.
// Full quality, no compression (user, 3 Dec 2026): the GLBs are the Blender export as is (no mesh simplification, no
// quantization) and carry the Pacific Sand 4k atlas and 4k normal map; finish swaps load 4k (2k on phones).
// PA-102 from Palisades_Bed.blend (the tracker's file for both beds; it is the Queen size). PA-101 King is that model
// widened to the King width, so it uses the PA-102 atlas.
// PA-106 from the BOM PA-106 R01 and the catalogue renders, with the team's wood shader, until the team's
// Palisades_Mirror_Plester.blend is in reach.
export const BAKED_3D: Record<string, string> = {
  'PA-101': 'pa-102',
  'PA-102': 'pa-102',
  'PA-103': 'pa-103',
  'PA-104': 'pa-104',
  'PA-105': 'pa-105',
  'PA-106': 'pa-106',
};
export const atlasOf = (code: string | null | undefined) => (code && BAKED_3D[code] ? `/3d/tex/${BAKED_3D[code]}` : undefined);
