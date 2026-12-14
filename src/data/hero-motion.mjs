// Landing hero motion video (14 Dec 2026): each collection room's cover first plays its motion shot, then fades into its
// hero photo (LP 1 LINK). Source: the VIDEO MOTION column of the WEBSITE TRACKER, on the room's hero row (the same row
// as its LP 1 LINK). Keys as in hero-focus.mjs: `<collection slug>/<room>`.
//
// The Drive files are shared with talaliving.com only, so the build cannot fetch them; they are copied by hand into
// public/motion/ as web versions: 1280x720 (16:9, the cover's own box; the 4:3 and wider Silver Lake clips are cut to
// it from the middle), H.264, 30 fps, no sound, faststart, plus the first frame as a .jpg poster.
// Beechwood bedroom is trimmed at 12.4 s, where the source fades to black.
//
// A cover not listed shows its photo as before. Without script, with "reduce motion" or "save data" no video plays.
const v = (name, drive) => ({ video: `/motion/${name}.mp4`, poster: `/motion/${name}.jpg`, drive });

export const heroMotion = {
  'doheny/bedroom': v('doheny-bedroom', '1v184EIkK5jwwv52uBKgrHml2v_XfF2MK'),
  'doheny/living': v('doheny-living', '1qvi0X85CR0POUruU04s6Psa-C4SUEJqY'),
  'calabasas/bedroom': v('calabasas-bedroom', '1QaUEetjbQWLMQip0ocIoDCcjeXjHcDP-'),
  'calabasas/living': v('calabasas-living', '140yFk8A5yP9-YYVsZQE0AgWj9MDDf0FB'),
  'palisades/bedroom': v('palisades-bedroom', '12xhIWKqhZvwbH1tCLMJlcZXb04RGf9bF'),
  'beechwood/bedroom': v('beechwood-bedroom', '19e3-xPKmSxu8w9-a6pWVkJLDeR5pGSnN'),
  'beechwood/dining': v('beechwood-dining', '1ekeKzkIg9SFY20VIAHhrv9W1MyTJ7RKl'),
  'zuma/bedroom': v('zuma-bedroom', '1JXTd91t-5vX9gsdPe8AdQnwJ9PoaukjI'),
  'zuma/living': v('zuma-living', '1uKCVhwlVy8e9pydK3Uimpb_He1_YomUS'),
  'zuma/dining': v('zuma-dining', '1N8pY9Xwr1UnWfmbCqgRyqXngGY7O1Fu5'),
  'silver-lake/bedroom': v('silver-lake-bedroom', '17JOgyxFC0knPdFRBeWdZvrOJkKZf-h_M'),
  'silver-lake/living': v('silver-lake-living', '1F98zJl5vfT8-X4DKtOM0CSw2HdfB9ZJG'),
  'silver-lake/dining': v('silver-lake-dining', '1ryYrfC1nU1u26yAN7qkCSfzKUDMOw71b'),
};

export const motionOf = (key) => heroMotion[key] ?? null;
