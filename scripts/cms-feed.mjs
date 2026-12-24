// The website feed of the TalaStudio workspace (workspace.talastudio.net, /api/cms/website-source): the collections Evin or
// an admin has released there. A released collection comes from the feed as a whole (rooms, items, texts, pictures, 3D views,
// hero videos); every other collection keeps coming from the WEBSITE TRACKER sheet, so they move over one by one.
//
// Off without CMS_URL. With it, four build variables are needed (entered in Cloudflare by the account owner, never in git):
//   CMS_URL                 https://workspace.talastudio.net
//   CMS_EXPORT_TOKEN        the same value as the workspace's secret CMS_EXPORT_TOKEN
//   CF_ACCESS_CLIENT_ID     a Cloudflare Access service token for the workspace
//   CF_ACCESS_CLIENT_SECRET
// CMS_STAGE=preview (npm run build:preview) asks for everything as it would be released now, for the closed preview site.
//
// A feed that cannot be read stops the build: the website that is up stays up, and never falls back to older texts.
export const STAGE = process.env.CMS_STAGE === 'preview' ? 'preview' : 'live';
const BASE = (process.env.CMS_URL ?? '').replace(/\/$/, '');
const NEEDS = ['CMS_EXPORT_TOKEN', 'CF_ACCESS_CLIENT_ID', 'CF_ACCESS_CLIENT_SECRET'];

export const cmsOn = BASE !== '';
export const cmsHeaders = () => ({
  'x-cms-token': process.env.CMS_EXPORT_TOKEN ?? '',
  'cf-access-client-id': process.env.CF_ACCESS_CLIENT_ID ?? '',
  'cf-access-client-secret': process.env.CF_ACCESS_CLIENT_SECRET ?? '',
});

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const FILE = new RegExp(`/api/cms/(image|frame)/(${UUID})$`, 'i');

// How a picture of the feed is named here and in the record (manifest.json is public, so no workspace address in it):
//   cms:<id>    a file uploaded in the workspace (one id = one file, it never changes)
//   frame:<id>  one render of a 3D view
//   r2:<hash>   a picture that is in the bucket already
//   anything else as it is: a Google Photos album or Drive link, or a file of this site (/swatches/…, /motion/…)
export function feedLink(v) {
  if (typeof v !== 'string' || !v) return null;
  const file = v.match(FILE);
  if (file) return `${file[1] === 'frame' ? 'frame' : 'cms'}:${file[2].toLowerCase()}`;
  const stored = v.match(/^https:\/\/media\.talastudio\.net\/img\/([0-9a-f]{16})\//);
  if (stored) return `r2:${stored[1]}`;
  const own = v.match(/^https:\/\/(?:www\.)?talastudio\.net(\/.+)$/);
  if (own) return own[1];
  return /^https:\/\//.test(v) ? v : null;
}
// Where an uploaded file is downloaded from: the original, streamed from Drive by the workspace
export const fileUrl = (link) => {
  const [kind, id] = link.split(':');
  return `${BASE}/api/cms/${kind === 'frame' ? 'frame' : 'image'}/${id}`;
};

export async function readFeed(fetchRetry) {
  if (!cmsOn) {
    if (STAGE === 'preview') throw new Error('a preview build needs the workspace feed (CMS_URL)');
    return null;
  }
  const missing = NEEDS.filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`the workspace feed is on (CMS_URL) but ${missing.join(', ')} is not set`);
  // manual: a service token that is not accepted is answered with a redirect to a login page
  const r = await fetchRetry(`${BASE}/api/cms/website-source${STAGE === 'preview' ? '?stage=preview' : ''}`, { headers: cmsHeaders(), redirect: 'manual' });
  if (!r.ok) throw new Error(`the workspace feed answered HTTP ${r.status}${r.status >= 300 && r.status < 400 ? ' (the Cloudflare Access service token was not accepted)' : ''}`);
  const feed = await r.json().catch(() => null);
  if (!feed || !Array.isArray(feed.rooms) || !Array.isArray(feed.items) || !Array.isArray(feed.releases)) throw new Error('the workspace feed is not in the expected form');
  if ((feed.stage ?? 'live') !== STAGE) throw new Error(`asked the workspace for the ${STAGE} feed and got "${feed.stage ?? 'live'}"`);
  return feed;
}
