// The closed preview of talastudio.net (preview.talastudio.net): the website as it would look with everything that is ready in
// the workspace, built by `npm run build:preview`. Settings: wrangler.preview.jsonc. Setup: docs/workspace-feed.md.
//
// * Nobody gets in without the login: every request, pages and pictures alike, must carry a valid Cloudflare Access token for
//   this site. Access puts it there; a site that is not (or no longer) behind Access answers 403 to everyone.
// * Pictures of unreleased collections are in the public bucket under addresses nobody can guess, and those addresses must
//   not get out. The pages name them /m/img/<stand-in>/…; names.json, only in this Worker, says which file that is.
import names from './names.json';

let keys = null; // Access's public keys, kept for an hour
async function accessKeys(team, fresh) {
  if (!keys || fresh || Date.now() - keys.at > 3600_000) {
    const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
    if (!r.ok) throw new Error('the keys of Cloudflare Access cannot be read');
    keys = { at: Date.now(), list: (await r.json()).keys };
  }
  return keys.list;
}
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = (s) => JSON.parse(new TextDecoder().decode(bytes(s)));

export async function allowed(token, team, aud, now = Date.now()) {
  if (!token || !team || !aud) return false;
  try {
    const [head, body, sig] = token.split('.');
    const { kid, alg } = json(head);
    const claims = json(body);
    if (alg !== 'RS256' || claims.iss !== `https://${team}` || ![claims.aud].flat().includes(aud) || !(claims.exp * 1000 > now)) return false;
    const jwk = (await accessKeys(team)).find((k) => k.kid === kid) ?? (await accessKeys(team, true)).find((k) => k.kid === kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(sig), new TextEncoder().encode(`${head}.${body}`));
  } catch { return false; }
}

const CLOSED = { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' };

// The file in the bucket behind an address of the preview: /m/img/<name>/<file> or /m/video/<name>.mp4
export function fileOf(path, known = names) {
  const m = path.match(/^\/m\/(?:img\/([0-9a-f]{16})\/([a-z0-9-]+\.(?:webp|avif))|video\/([0-9a-f]{16})\.mp4)$/);
  const hash = m && known[m[1] ?? m[3]];
  return hash ? (m[1] ? `img/${hash}/${m[2]}` : `video/${hash}.mp4`) : null;
}

export default {
  async fetch(req, env) {
    if (!await allowed(req.headers.get('cf-access-jwt-assertion'), env.ACCESS_TEAM_DOMAIN, env.ACCESS_AUD)) {
      return new Response('This preview is only open to TalaStudio staff who are signed in.', { status: 403, headers: CLOSED });
    }
    const path = new URL(req.url).pathname;
    if (!path.startsWith('/m/')) {
      const page = await env.ASSETS.fetch(req);
      const res = new Response(page.body, page);
      for (const [k, v] of Object.entries(CLOSED)) res.headers.set(k, v);
      return res;
    }
    const key = fileOf(path);
    const ranged = req.headers.has('range');
    const file = key && await env.PICTURES.get(key, ranged ? { range: req.headers } : undefined);
    if (!file) return new Response('Not found', { status: 404, headers: CLOSED });
    const h = new Headers({ ...CLOSED, 'cache-control': 'private, max-age=3600', 'accept-ranges': 'bytes' });
    file.writeHttpMetadata(h);
    h.set('cache-control', 'private, max-age=3600');
    if (ranged && file.range) {
      const from = file.range.offset ?? 0;
      const length = file.range.length ?? file.size - from;
      h.set('content-range', `bytes ${from}-${from + length - 1}/${file.size}`);
      h.set('content-length', String(length));
      return new Response(file.body, { status: 206, headers: h });
    }
    h.set('content-length', String(file.size));
    return new Response(file.body, { headers: h });
  },
};
