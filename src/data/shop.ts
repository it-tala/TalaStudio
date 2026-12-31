// Everything about ordering that Tala has not confirmed yet, or may want to change, in one place.
// The pages read it from here; no number or rule below is repeated anywhere else.

export const preview = {
  // The strip on top of every page of this branch. Empty text: no strip.
  strip: 'Preview of the new website. Sign in and orders are a demonstration.',
};

export const rules = {
  // Minimum pieces of one item in one wood finish. EXAMPLE VALUE (20 is the user's example): confirm before release.
  // 0 switches the minimum off everywhere.
  minimum: 20,
  minimumConfirmed: false,
  // Draft reason, waiting for Tala's confirmation
  minimumReason: 'Each piece and finish is a separate production run. Setting up the machines and mixing the finish takes the same work for a few pieces as for many, and one run keeps the colour even.',
  // Most collections in one container: null = no limit shown (company notes say one or two, not confirmed)
  maxCollections: null as number | null,
  // Letters in front of carton codes per collection, e.g. { doheny: 'DO' }: shows DO-104-1 instead of 104-1.
  // Left empty until DO or DH is decided.
  cartonPrefix: {} as Record<string, string>,
  // Shown under "How to buy". Payment stages, lead time and delivery terms come here once confirmed.
  terms: 'Sold by the container. Payment stages, minimum order and lead time are part of your quote.',
};

// How cartons are placed (mm). Allowance per carton, space kept free under the roof and at the doors, most layers of glass
export const loading = { gap: 15, top: 100, door: 100, layers: 3 };

// Inside sizes (mm) and volume (m³) as listed by Hapag-Lloyd; other carriers differ slightly
export type BoxId = '20' | '40' | '40hc';
export const boxes: { id: BoxId; name: string; l: number; w: number; h: number; m3: number }[] = [
  { id: '20', name: '20 ft', l: 5900, w: 2352, h: 2395, m3: 33 },
  { id: '40', name: '40 ft', l: 12032, w: 2352, h: 2395, m3: 68 },
  { id: '40hc', name: '40 ft high cube', l: 12032, w: 2350, h: 2700, m3: 76 },
];
export const defaultBox: BoxId = '40hc';

export const contact = { email: 'hello@talastudio.net' };

// Fabrics offered on upholstered pieces (fabric schedule, 27 Nov 2026). Colours are approximate.
export const fabrics: { name: string; color: string }[] = [
  { name: 'Cream Oatmeal', color: '#C9BDAE' },
  { name: 'Camel Sand', color: '#9D7E5E' },
  { name: 'Sandstone', color: '#AF785F' },
  { name: 'Mocha Brown', color: '#8C715D' },
  { name: 'Olive-Taupe Green', color: '#6E5F48' },
  { name: 'Mist Blue', color: '#A4AAAB' },
  { name: 'Navy Ink', color: '#2B313F' },
];
// Fallback colour of a wood finish whose photo is not in the sheet
export const woodColors: Record<string, string> = { 'Pacific Sand': '#E8CCA8', Driftwood: '#B89B82', 'Smoked Oak': '#745740', Ember: '#5A3A2A' };
// A piece without finishes in the sheet yet (Silver Lake) is offered in the finish of its photo
export const asShown = 'As shown';

// Each collection's own colours: page, text, softer text. A collection not listed gets the neutral look.
// The order here is the order on the site; collections not listed follow.
export const looks: Record<string, { bg: string; ink: string; soft: string }> = {
  doheny: { bg: '#EBDDD2', ink: '#33241B', soft: '#5F4B3F' },
  'silver-lake': { bg: '#26221E', ink: '#F5F1EA', soft: '#CFC6B9' },
  calabasas: { bg: '#E8CDAE', ink: '#38220F', soft: '#5D422B' },
  beechwood: { bg: '#4A2E22', ink: '#FAF1E8', soft: '#E0CBBB' },
  zuma: { bg: '#F0D6C3', ink: '#3A2217', soft: '#65483A' },
  palisades: { bg: '#E9DFCF', ink: '#2F271C', soft: '#5C5040' },
};
export const neutralLook = { bg: '#FFFFFF', ink: '#26221E', soft: '#5D5750' };

// "Start with one of our best" on the landing page: collection and the room of its cover
export const best = [['silver-lake', 'bedroom'], ['beechwood', 'dining'], ['calabasas', 'living']];

// Ready-made containers on the landing page. EXAMPLES made for this preview, to replace with Tala's own mixes.
// A mix whose pieces are not on the site is left out.
export const mixes: { id: string; name: string; lines: Record<string, number> }[] = [
  { id: 'doheny-bedroom', name: 'Doheny bedroom', lines: { 'DH-101': 20, 'DH-103': 40, 'DH-104': 20, 'DH-106': 20 } },
  { id: 'calabasas-living', name: 'Calabasas living', lines: { 'CA-201': 20, 'CA-209': 20, 'CA-210': 40 } },
  { id: 'beechwood-dining', name: 'Beechwood dining', lines: { 'BW-301': 20, 'BW-316': 40, 'BW-319': 20 } },
];
