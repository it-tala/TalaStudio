// Landing hero camera moves (Dec 2026, after rh.com): each collection room's cover opens with a short camera move made
// from its own photo, slowing to a stop exactly on the photo, so nothing changes when the motion ends (an AI clip ending
// on a different frame showed a visible switch, 11 Dec 2026). Keys as in hero-focus.mjs: `<collection slug>/<room>`.
//
//   move  pan       camera slides left to right, slightly close, and settles
//         pan-back  the same, right to left
//         settle    starts close and eases back to the full picture
//         turn      a slight turn (about 2°) that straightens as it settles
//         crane     camera comes down from slightly above and settles
//
// The moves themselves are in styles/motion.css. A cover not listed shows its picture as before. Without script or
// with "reduce motion" nothing moves.
export const heroMotion = {
  'doheny/bedroom': { move: 'pan' },
  'doheny/living': { move: 'settle' },
  'palisades/bedroom': { move: 'turn' },
  'calabasas/bedroom': { move: 'crane' },
  'calabasas/living': { move: 'pan-back' },
  'beechwood/bedroom': { move: 'settle' },
  'zuma/bedroom': { move: 'pan' },
  'silver-lake/bedroom': { move: 'crane' },
};

export const motionOf = (key) => heroMotion[key] ?? null;
