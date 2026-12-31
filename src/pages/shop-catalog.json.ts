// Every piece the visitor can put in a container, read by the browser (lib/shop/client.ts). No prices.
import { groups } from '../lib/shop/catalog';
export const GET = async () => new Response(JSON.stringify((await groups()).flatMap((g) => g.pieces)), { headers: { 'content-type': 'application/json' } });
