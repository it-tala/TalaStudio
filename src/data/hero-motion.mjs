// Landing hero motion shots (Dec 2026, after rh.com): a short camera move (pan, push-in, orbit) that plays once over a
// hero cover and then fades away into the real photo, which stays. One clip per collection room
// (`<collection slug>/<room>`, the same keys as hero-focus.mjs); a cover without a clip shows its photo as before.
//
//   video   the clip, 16:9 like the cover, no sound, about 3 s, H.264 MP4 with faststart (public/motion/).
//   fadeAt  seconds into the clip when it starts fading into the photo: just as the camera comes to rest.
//
// The clip should end on (or very close to) the photo's framing, or the furniture seems to shift during the fade.
// Each clip plays once per visit, the first time its cover is shown. Without script, with "reduce motion" or with the
// browser's data saver on, the photo shows as before.
export const heroMotion = {
  'doheny/bedroom': { video: '/motion/doheny-bedroom-pan.mp4', fadeAt: 2.6 },
};

export const motionOf = (key) => heroMotion[key] ?? null;
