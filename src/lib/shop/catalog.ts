// Build time: the collections of the site as the new pages need them, from the same content as the live site
// (src/data/collections.ts and content.json). One entry per collection, its rooms in order, its pieces per room.
import { getCollections, imageUrl, type Collection } from '../supabase';
import { content, atWidth, type ContentItem } from '../content';
import { edgeBackground } from '../edge';
import { groupItems } from '../items';
import { motionOf } from '../../data/hero-motion.mjs';
import { swatch } from '../../data/finishes';
import { cartonsOf, isGlass } from '../../data/cartons.mjs';
import { looks, neutralLook, woodColors, asShown } from '../../data/shop';

export type Wood = { name: string; css: string };
export type Piece = {
  code: string; no: string; name: string; collection: string; slug: string; room: string;
  size: [number, number, number] | null; note: string | null; woods: Wood[]; fabric: boolean;
  thumb: string; pics: string[]; cartons: [number, number, number, number][] | null; estimated: boolean; glass: boolean;
};
export type Room = { room: string; label: string; oldSlug: string; hero: string | null; band: string | null; description: string | null; motion: { video: string; poster: string | null } | null; pieces: Piece[] };
export type Group = { slug: string; name: string; look: { bg: string; ink: string; soft: string }; rooms: Room[]; pieces: Piece[] };

const SOON = '/placeholders/coming-soon.webp';
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const roomOrder = ['bedroom', 'living', 'dining', 'other'];

const title = (s: string) => s.replace(/\bTv\b/g, 'TV');

function piece(it: ContentItem, slug: string): Piece {
  const p = it.photos;
  const pics = [...new Set([p.front, p.perspective, p.room, p.detail, p.back].filter((s): s is string => !!s))];
  if (!pics.length) pics.push(SOON);
  const upholstered = /see fabric options|fabric upholstery/i.test(it.specification.join('\n')) || /sofa|arm ?chair/i.test(it.name);
  return {
    code: it.code, no: it.code.replace(/^\D+/, ''), name: title(it.name), collection: it.collection, slug, room: it.room,
    size: it.size, note: it.description, fabric: upholstered,
    woods: it.finishes.length ? it.finishes.map((f) => ({ name: f.name, css: swatch(f.name).replace('#cfc8bc', woodColors[f.name] ?? '#cfc8bc') })) : [{ name: asShown, css: '#cfc8bc' }],
    thumb: atWidth(pics[0], 640), pics: pics.map((s) => atWidth(s, 1200)),
    ...(cartonsOf(it.code, it.name, it.size) as { cartons: Piece['cartons']; estimated: boolean }), glass: isGlass(it.code, it.name),
  };
}

async function room(c: Collection, slug: string): Promise<Room> {
  const key = `${slug}/${c.room}`;
  const hero = c.hero_is_room ? imageUrl(c.hero_image_path) : null;
  // The pieces in catalog order (lib/items)
  const items = content.items.filter((it) => slugify(it.collection) === slug && it.room === c.room);
  const order = groupItems(c).map((g) => g.folder);
  const at = (f: string) => (order.indexOf(f) < 0 ? order.length : order.indexOf(f));
  return {
    room: c.room, label: c.room === 'other' ? 'More pieces' : cap(c.room), oldSlug: c.slug, hero,
    band: hero ? await edgeBackground(hero, 16 / 9) : null, description: c.description,
    motion: content.motion && key in content.motion ? content.motion[key] : motionOf(key),
    pieces: items.sort((a, b) => at(a.folder) - at(b.folder)).map((it) => piece(it, slug)),
  };
}

let cache: Promise<Group[]> | null = null;
export const groups = () => (cache ??= (async () => {
  const all = await getCollections();
  const slugs = [...new Set(all.map((c) => slugify(c.name)))];
  const known = Object.keys(looks);
  slugs.sort((a, b) => (known.indexOf(a) + 1 || 99) - (known.indexOf(b) + 1 || 99));
  return Promise.all(slugs.map(async (slug) => {
    const mine = all.filter((c) => slugify(c.name) === slug).sort((a, b) => roomOrder.indexOf(a.room) - roomOrder.indexOf(b.room));
    const rooms = await Promise.all(mine.map((c) => room(c, slug)));
    return { slug, name: mine[0].name, look: looks[slug] ?? neutralLook, rooms, pieces: rooms.flatMap((r) => r.pieces) };
  }));
})());

export const roomList = (g: Group) => { const s = g.rooms.map((r) => r.label).join(', '); return s[0] + s.slice(1).toLowerCase(); };
export const coverOf = (g: Group, want?: string) => g.rooms.find((r) => r.room === want && r.hero) ?? g.rooms.find((r) => r.hero) ?? g.rooms[0];
