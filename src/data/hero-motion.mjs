// Landing hero motion video (14 Dec 2026): each collection room's cover first plays its motion shot, then fades into its
// hero photo (LP 1 LINK). Source: the VIDEO MOTION column of the WEBSITE TRACKER, on the room's hero row (the same row
// as its LP 1 LINK). Keys as in hero-focus.mjs: `<collection slug>/<room>`.
//
// The Drive files are shared with talaliving.com only, so the build cannot fetch them; they are copied by hand into
// public/motion/ as web versions: 720 px high in the aspect of the cover's own LP photo (so video and photo sit in the
// same box), H.264, 30 fps, no sound, faststart, plus the first frame as a .jpg poster.
// Each clip ends exactly on its LP photo (user, 14 Dec 2026): over its last 5 s the shot is moved/zoomed bit by bit
// onto the photo's framing, and the last 0.8 s morphs (optical flow) into the photo itself, so the last frame IS the
// photo and the change to it does not show. Beechwood bedroom is cut at 12.4 s, where the source fades to black.
// Revised clips from Drive folder 1VB3zYaM5HsmI5iGwvoOI-xizQhYGsG2_ (14 Dec 2026); Doheny bedroom, Calabasas living
// and Palisades bedroom keep their first versions.
//
// A cover not listed shows its photo as before. Without script, with "reduce motion" or "save data" no video plays.
const v = (name, drive) => ({ video: `/motion/${name}.mp4`, poster: `/motion/${name}.jpg`, drive });

export const heroMotion = {
  'doheny/bedroom': v('doheny-bedroom', '1v184EIkK5jwwv52uBKgrHml2v_XfF2MK'),
  'doheny/living': v('doheny-living', '1DVhbTg8Eygzins3n4x2gzwydETC5fUIC'),
  'calabasas/bedroom': v('calabasas-bedroom', '1MiXgYjWXB7_-G46XIBCo6MuY7aI3LLH7'),
  'calabasas/living': v('calabasas-living', '140yFk8A5yP9-YYVsZQE0AgWj9MDDf0FB'),
  'palisades/bedroom': v('palisades-bedroom', '12xhIWKqhZvwbH1tCLMJlcZXb04RGf9bF'),
  'beechwood/bedroom': v('beechwood-bedroom', '1hLIN5p3tgY2Jm4lfBG9SA0zenZJZjXcx'),
  'beechwood/dining': v('beechwood-dining', '1E_zCNUS_PuSBXIqmiV10CSEKoAhT3K_E'),
  'zuma/bedroom': v('zuma-bedroom', '1njbM0aD60oa69Pn3ahWasJ0uSipBGStZ'),
  'zuma/living': v('zuma-living', '1YVuf7YZ8d0_KGL-XCesq88fyTGe1g5GL'),
  'zuma/dining': v('zuma-dining', '1hFDeZTRFQb-qwgwq896CCQ0jcI-uz_VW'),
  'silver-lake/bedroom': v('silver-lake-bedroom', '1dgh3yOQYX1pCo7lb-HfHv5w_WSqr1Tgs'),
  'silver-lake/living': v('silver-lake-living', '1tgwxMgoZ1wiZRVyFBsEkaz4bA5Uiwb9E'),
  'silver-lake/dining': v('silver-lake-dining', '1YRLo1KuSF89r1KVjHbLsgn9JUbjSeC_3'),
};

export const motionOf = (key) => heroMotion[key] ?? null;
