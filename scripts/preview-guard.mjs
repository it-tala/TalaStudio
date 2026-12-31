// This branch is the preview of the new website: demonstration sign-in, example minimum order, every page noindex.
// A build of it on main would put that on talastudio.net, so it stops here on purpose. Before release: replace the
// demonstration sign-in (src/lib/shop/account.ts), confirm src/data/shop.ts, undo noindex (Base.astro, public/_headers)
// and take this file out of "build" in package.json.
import { execSync } from 'node:child_process';
const git = () => { try { return execSync('git rev-parse --abbrev-ref HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const branch = process.env.WORKERS_CI_BRANCH || process.env.CF_PAGES_BRANCH || git();
// On Cloudflare without a known branch: stop as well, rather than guess
if (branch === 'main' || (process.env.WORKERS_CI && !process.env.WORKERS_CI_BRANCH)) {
  console.error(`Stopped: this is the preview of the new website and is not ready for the live site (branch "${branch || 'unknown'}"). See scripts/preview-guard.mjs.`);
  process.exit(1);
}
