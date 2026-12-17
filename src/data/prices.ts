// FOB prices in US dollars, by STANDARD CODE (the code the site shows).
// Source: TS CONSOLIDATED LINE SHEET, tab PRICELIST REV B (17 Dec 2026). That tab lists items by the old CODE column
// of the WEBSITE TRACKER; each price here was moved to the item's STANDARD CODE (e.g. price list DH-102 King Bed ->
// DH-101). null = no price yet (no BOM): the site shows "Price on request".
// To update: change the numbers here and PRICE_LIST below. The structured data stays without offers.
export const PRICE_LIST = 'Price list Rev B, 17 Dec 2026';

const prices: Record<string, number | null> = {
  // Doheny
  'DH-101': 460, 'DH-102': 415, 'DH-103': 55, 'DH-104': 279, 'DH-105': 241, 'DH-106': 46, 'DH-107': 128,
  'DH-201': null, 'DH-205': null, 'DH-209': 129, 'DH-210': 57, 'DH-211': 91, 'DH-213': 82,
  // Palisades
  'PA-101': 295, 'PA-102': 265, 'PA-103': 55, 'PA-104': 295, 'PA-105': 169, 'PA-106': 39,
  // Calabasas
  'CA-101': 388, 'CA-102': 349, 'CA-103': 69, 'CA-104': 229, 'CA-105': 192, 'CA-106': 109,
  'CA-201': null, 'CA-205': null, 'CA-209': 135, 'CA-210': 62, 'CA-213': 185, 'CA-215': 285,
  // Beechwood
  'BW-101': 378, 'BW-102': 315, 'BW-103': 74, 'BW-104': 239, 'BW-105': 189, 'BW-106': 42,
  'BW-301': 188, 'BW-316': 68, 'BW-319': 328, 'BW-901': 52,
  // Zuma
  'ZA-101': 370, 'ZA-102': 317, 'ZA-103': 89, 'ZA-104': 351, 'ZA-105': 270, 'ZA-106': 130,
  'ZA-201': null, 'ZA-205': null, 'ZA-209': 210, 'ZA-210': 70,
  'ZA-301': 233, 'ZA-316': 78, 'ZA-319': 331, 'ZA-901': 130,
  // Silver Lake
  'SL-101': 304, 'SL-102': 339, 'SL-103': 100, 'SL-104': 240, 'SL-105': 195, 'SL-129': 348,
  'SL-201': null, 'SL-205': null, 'SL-209': 142, 'SL-210': 71, 'SL-213': 189,
  'SL-301': 172, 'SL-316': 62, 'SL-408': 379, 'SL-901': 48,
};

// "US$460 FOB", "Price on request" for a known item without a price, null for a code not in the price list
export function priceOf(code: string | null): string | null {
  if (!code) return null;
  const key = code.toUpperCase().replace(/W$/, '');
  if (!(key in prices)) return null;
  const p = prices[key];
  return p == null ? 'Price on request' : `US$${p.toLocaleString('en-US')} FOB`;
}
