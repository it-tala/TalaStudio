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
// 16 Dec 2026, new 5 s clips from the tracker's VIDEO MOTION column, each at its own size and frame rate: zuma-living,
// zuma-dining (1280x720, 24 fps), silver-lake-bedroom (1280x720, 60 fps), silver-lake-living (1136x800, 24 fps),
// silver-lake-dining (1280x720, 24 fps).
// 16 Dec 2026, calabasas-bedroom: the new 5 s clip (1920x1080, 24 fps); the 15 MB Drive file was over the connector limit,
// so the user uploaded it to the chat directly.
// Still the earlier clip: palisades-bedroom (the tracker still links that one).
// 16 Dec 2026, smooth 60 fps at 2560x1440 (motion-interpolated with ffmpeg minterpolate, then lanczos upscale; H.264
// CRF 21, posters 1280x720): doheny-bedroom, doheny-living, calabasas-bedroom, calabasas-living, beechwood-bedroom,
// beechwood-dining, zuma-bedroom, palisades-bedroom.
// 16 Dec 2026, newest clips from the user, also 60 fps at 1440p (from 720p sources): zuma-living, zuma-dining,
// silver-lake-dining (2560x1440, CRF 23), silver-lake-living (2044x1440, own aspect, CRF 21), silver-lake-bedroom
// (already 60 fps, only upscaled, CRF 23). Every listed clip is now 60 fps.
// 16 Dec 2026 (evening), new tracker VIDEO MOTION clips for every room except palisades-bedroom (unchanged): all 60 fps
// sources, re-encoded without sound (H.264 CRF 21 for the 2560x1440 sources, 720p sources lanczos-upscaled to 1440p at
// CRF 23; silver-lake-living 2044x1440, own aspect). Last frames checked: each ends on its room shot. Doheny living and
// Calabasas bedroom came from the user's chat upload (Drive files over the 10 MB connector limit).
// 19 Dec 2026, Encinal (branch encinal): encinal-bedroom, encinal-living, encinal-dining from the tracker's VIDEO MOTION
// folder. The current files there (encinal_<room>_1080p_60fps.mp4, 14 to 15 MB) are over the 10 MB connector limit, so
// these are made from the 720p 60 fps versions in the folder's ARCHIVE (same shots, 5 s, ending on the room shot),
// lanczos-upscaled to 2560x1440 at CRF 23 like the other 720p sources. Swap in the 1080p files when they are at hand;
// the `drive` ids below are the 720p sources used.
//
// A cover not listed shows its photo as before. Without script, with "reduce motion" or "save data" no video plays.
const v = (name, drive) => ({ video: `/motion/${name}.mp4`, poster: `/motion/${name}.jpg`, drive });

export const heroMotion = {
  'doheny/bedroom': v('doheny-bedroom', '1ilf_cOFHGY0EtgnHoJ9vX8D8cwECrg44'),
  'doheny/living': v('doheny-living', '1iWoqJSaBRLNNM6eLpkg306eOPT0nU2d4'),
  'calabasas/bedroom': v('calabasas-bedroom', '1Ouoz0Qhx_KUIUUICAfuwvPSS0e0JJeke'),
  'calabasas/living': v('calabasas-living', '15vJYE4M3zwftPgLMzwktNzPF7Q2UtKc5'),
  'palisades/bedroom': v('palisades-bedroom', '12xhIWKqhZvwbH1tCLMJlcZXb04RGf9bF'),
  'beechwood/bedroom': v('beechwood-bedroom', '1Ij60PlC0HDuU6qpE0IxJbTpXlQF0_Sln'),
  'beechwood/dining': v('beechwood-dining', '16ljQeuKn3cFNLM8fNWto4MQzazlWRTei'),
  'zuma/bedroom': v('zuma-bedroom', '1IKnqiVPpgo5vzHs4ifIBMBC_9CGTXj5r'),
  'zuma/living': v('zuma-living', '1RBee5oEAIjVJBU6-nmQ9iakP0l3dcK4N'),
  'zuma/dining': v('zuma-dining', '1PcrcJ8h7p2A5H9KhRASisLJ35xKjSpP2'),
  'silver-lake/bedroom': v('silver-lake-bedroom', '1vFZqUgEYGKi0jKq-T878OvA9LRLCOSJh'),
  'silver-lake/living': v('silver-lake-living', '1BzVUrcUu1EhzWHRkmDd7RgliG6U7_8VH'),
  'silver-lake/dining': v('silver-lake-dining', '1nLF-yTgm_YE4fTbEciv4UQ6zmBSxWOl7'),
  'encinal/bedroom': v('encinal-bedroom', '1wjFw5BpZK9HCKic3XZeisDcOW0IQoY97'),
  'encinal/living': v('encinal-living', '1tpKtktN_S2OGoEV_0h0jucCrbuPvbXsF'),
  'encinal/dining': v('encinal-dining', '1gH0tnF4kSIg--trsMidNiVKiPCsS49Be'),
};

export const motionOf = (key) => heroMotion[key] ?? null;
