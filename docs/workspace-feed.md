# The workspace feed and the preview site

Collections move from the WEBSITE TRACKER sheet to the TalaStudio workspace one by one. A collection that has been **released** in the
workspace (Website › Releases) is read from there as a whole: rooms, items, texts, pictures, 3D views and hero videos. Every other
collection keeps coming from the sheet. The general pages (About, Contact, Insights…) are still in this repo.

**Off by default.** Without `CMS_URL` the build is what it was: the sheet only.

| Part | Where |
|---|---|
| Reading the feed | `scripts/cms-feed.mjs` |
| Merging it with the sheet, pictures, 3D, videos | `scripts/sync-content.mjs` |
| Rooms and their order | `src/data/collections.ts` (`shownEntries`): a room of the feed takes its place, a new one goes to the end |
| 3D view | `src/lib/spin.ts`, inside the item viewer (`src/lib/viewer.ts`) |
| The closed preview site | `preview/worker.mjs`, `wrangler.preview.jsonc`, `npm run build:preview` |

## Build variables

Cloudflare › Workers & Pages › the Worker › Settings › **Build** › Variables and secrets. Entered by the account owner, never in git or chat.

| Variable | Value |
|---|---|
| `CMS_URL` | `https://workspace.talastudio.net` |
| `CMS_EXPORT_TOKEN` | the same value as the workspace Worker's secret `CMS_EXPORT_TOKEN` |
| `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` | a Cloudflare Access service token that the workspace accepts |

The whole setup in order, with the deploy hooks: `docs/website-connection.md` in `talait/talastudio-supabase`.

## What stops a build (the site that is up stays up)

- The feed cannot be read, the token is refused, or it answers for the other stage.
- `main` would show fewer than half of the items it showed before. Meant that way: set `ALLOW_FEWER_ITEMS=1` for one build.

## Pictures

- One bucket, `talastudio-media`, shared with the workspace. The workspace's converter (office PC) uses the same recipe and the same
  names, so a released picture is normally there already and is not converted again. Change a recipe in both places or not at all.
- A 3D view is 31 renders (61 for a half turn) in two sizes, 480 and 1440 px (about 2.6 MB per set). The page loads the small ones first, then the sharp ones, and only when
  a visitor opens the view. A build converts missing sets for at most `SPIN_MINUTES` (8); a set that does not fit is left out and reported,
  and the next build goes on with it.
- A room's phone picture (9:16) is always one the team uploaded; the build never cuts one from the desktop hero. Upright screens show it whole in a
  taller hero, without the video. A room without one shows its whole desktop picture there.
- Hero videos are copied as they are to `video/<hash>.mp4`.
- Pictures of the last releases are kept by `--prune` (`feed.keep`), so an earlier release can be put back.
- The bucket is in Asia-Pacific and the visitors are in America. Files are cached by Cloudflare near the visitor for up to a year, but the first
  visitor of a rarely opened 3D view waits for Asia. That is why the small renders go first. Check `cf-cache-status: HIT` on a second request
  of a file on media.talastudio.net after the connection.

## Preview site

`preview.talastudio.net` is a Worker of its own (`talastudio-preview`), so it can never replace the live site. It shows every collection as a release
of it would look now, also those not released yet, with the badge "Preview, not public". It

- answers 403 to everyone without a valid Cloudflare Access login, pages and pictures alike, also when Access is switched off by mistake;
- never contains the bucket address of a picture: pages use stand-in names (`/m/img/<stand-in>/…`), and `preview/names.json` (not in git) is only
  inside the Worker;
- does not write `manifest.json`, does not count visits, and tells search engines to stay away.

## Going back

Remove `CMS_URL` from the build variables and start a build: everything comes from the sheet again. A collection that only exists in the
workspace is then no longer on the site.
