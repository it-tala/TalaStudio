// Landing hero motion video (14 Dec 2026): each collection room's cover first plays its motion shot, then fades into its
// hero photo (LP 1 LINK). Source: the VIDEO MOTION column of the WEBSITE TRACKER, on the room's hero row (the same row
// as its LP 1 LINK). Keys as in hero-focus.mjs: `<collection slug>/<room>`.
//
// The Drive files are shared with talaliving.com only, so the build cannot fetch them; they are copied by hand into
// public/motion/ as web versions: H.264, no sound, faststart, each at its own frame rate (24, 30 or 60 fps; no
// conversion, which made every 4th frame repeat), plus the first frame as a .jpg poster.
// 15 Dec 2026, new 5 s versions that end exactly on the LP photo, kept at their own 1920x1080 (zuma-bedroom 1280x720):
// doheny-bedroom, beechwood-bedroom, beechwood-dining, zuma-bedroom, calabasas-living, doheny-living (doheny_living_5detik
// from tala-server, 08:49 UTC).
// Still the earlier clips (1280x720, cut to 16:9): the rest. The tracker already links a new version of calabasas-bedroom,
// but that file is over 10 MB and could not be fetched yet; drive ids below are the old ones.
//
// A cover not listed shows its photo as before. Without script, with "reduce motion" or "save data" no video plays.
const v = (name, drive) => ({ video: `/motion/${name}.mp4`, poster: `/motion/${name}.jpg`, drive });

export const heroMotion = {
  'doheny/bedroom': v('doheny-bedroom', '1iHNOR4kjWhI_ZjVrduLn59bXbAkHnf4n'),
  'doheny/living': v('doheny-living', '1OG7PBjYwu0jWVBrCBdKT8erCjntrvvDw'),
  'calabasas/bedroom': v('calabasas-bedroom', '1MiXgYjWXB7_-G46XIBCo6MuY7aI3LLH7'),
  'calabasas/living': v('calabasas-living', '1MBFQBItbv5SLdNnuC8xuV41z8mOKIZgV'),
  'palisades/bedroom': v('palisades-bedroom', '12xhIWKqhZvwbH1tCLMJlcZXb04RGf9bF'),
  'beechwood/bedroom': v('beechwood-bedroom', '1uDa4fA4HD90PAJ0aBUfxa5vbbzvKekXb'),
  'beechwood/dining': v('beechwood-dining', '1U9_X-BItti1JEQ381zq2ayIg16cKrmiQ'),
  'zuma/bedroom': v('zuma-bedroom', '1X8wXYjb9RUjySekW9X1rsCPR4fJdJzKp'),
  'zuma/living': v('zuma-living', '1YVuf7YZ8d0_KGL-XCesq88fyTGe1g5GL'),
  'zuma/dining': v('zuma-dining', '1hFDeZTRFQb-qwgwq896CCQ0jcI-uz_VW'),
  'silver-lake/bedroom': v('silver-lake-bedroom', '1dgh3yOQYX1pCo7lb-HfHv5w_WSqr1Tgs'),
  'silver-lake/living': v('silver-lake-living', '1tgwxMgoZ1wiZRVyFBsEkaz4bA5Uiwb9E'),
  'silver-lake/dining': v('silver-lake-dining', '1YRLo1KuSF89r1KVjHbLsgn9JUbjSeC_3'),
};

export const motionOf = (key) => heroMotion[key] ?? null;
