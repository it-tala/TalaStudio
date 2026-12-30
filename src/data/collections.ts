// V1 static collections. Replaced by the Supabase table when the admin page is built.
//
// The items and their pictures come from the WEBSITE TRACKER tab of TS LINE SHEET, through the content pipeline
// (scripts/sync-content.mjs -> src/data/content.json, pictures in Cloudflare R2). Per collection room (a sheet row's
// COLLECTION and the room in ROOM / ITEM):
//   LP 1 LINK                          the room shot behind the collection (landing page hero): the first one in the room
//   RM 1 LINK                          the item in a room (the room shot slider on the landing page)
//   IT F LINK, IT P LINK, IT DET LINK  the item's photos: front (the catalog card), perspective, detail
//   STANDARD CODE, NAME, DIMENSION mm, WEBSITE DESCRIPTION, WEBSITE SPECIFICATION, FINISH 1–4, HANDLE COLOR
//                                      the item's code, name, size and spec (the last page of the item viewer)
// Each link is a Google Photos album; its first photo is used. Only watermarked photos belong in those albums.
//
// A collection released in the workspace (Website › Releases) comes from its feed as a whole instead: its rooms, their
// copy, items, pictures and videos (content.rooms). Its rooms keep the place they have in this list; a room that is not
// in the list follows at the end, so a new collection needs no change here.
//
// This list only says, for the collections still on the sheet, which collection rooms the site shows, in what order, and their copy. To show a collection
// room: add an entry below with published: true (its name and room must match the sheet). To hide one: published: false.
import type { Collection } from '../lib/supabase';
import { content, type ContentItem } from '../lib/content';

// soon: the room shows before its photos can be read (a new collection): every item without a readable photo gets the
// "Photos coming soon" picture (public/placeholders/coming-soon.webp) as its card, cover and viewer slide.
type Entry = { slug: string; name: string; room: Collection['room']; description: string | null; published: boolean; soon?: boolean };

export const collectionEntries: Entry[] = [
  { slug: 'doheny', name: 'Doheny', room: 'bedroom', description: 'A low bed with rounded wood edges and a padded headboard, with a night table, dresser and mirror to match.', published: true },
  // Palisades was listed as Temescal until 2 Nov 2026 ("Palasides" in the line sheet)
  { slug: 'palisades', name: 'Palisades', room: 'bedroom', description: 'Straight lines and a slatted headboard on a light wood frame, with a night table, dresser and chest to match. Simple to live with.', published: true },
  { slug: 'calabasas', name: 'Calabasas', room: 'bedroom', description: 'Honey Oak with tan leather cord: wrapped on the round top rail of the bed, the mirror rails and every brass pull. A bed, night table, six-drawer dresser, tall boy and mirror.', published: true },
  { slug: 'beechwood', name: 'Beechwood', room: 'bedroom', description: 'A rounded timber headboard with two open cut-outs over a padded panel. A night table, six-drawer dresser, tall boy and mirror, with milled pulls and johar wood accents.', published: true },
  { slug: 'doheny-living', name: 'Doheny', room: 'living', description: 'Bouclé seats held by rounded timber arms, with side and coffee tables topped in textured glass. A TV console and console table complete the room.', published: true },
  // Beechwood has no living room (3 Nov 2026)
  { slug: 'beechwood-dining', name: 'Beechwood', room: 'dining', description: 'A rectangular table and low-arm chairs with woven seats, a buffet with four doors inset with rattan webbing, and a mirror to match.', published: true },
  { slug: 'calabasas-living', name: 'Calabasas', room: 'living', description: 'Bouclé seating on a low timber base, with oval tables over woven rattan shelves. A TV console and an open cabinet complete the room.', published: true },
  // Zuma, room by room (2 Nov 2026)
  { slug: 'zuma', name: 'Zuma', room: 'bedroom', description: 'An upholstered bed on a timber box, with drawer pieces finished in hand-cast antique brass pulls. The mirror is Venetian antique glass.', published: true },
  { slug: 'zuma-living', name: 'Zuma', room: 'living', description: 'A sofa and armchair with side and coffee tables and an armoire, drawn to sit with the Zuma bedroom and dining pieces.', published: true },
  { slug: 'zuma-dining', name: 'Zuma', room: 'dining', description: 'A dining table and low-arm chairs with woven loom backs, a buffet, and a mirror in Venetian antique glass.', published: true },
  // Silver Lake ("Antracite", SL-…): on from the 7 Dec 2026 release, bedroom, living and dining. Last in the list,
  // so it comes last in the landing page hero and in Collections. Its photo links are Drive files shared inside the
  // company only, so the build cannot read them yet: soon gives the rooms their place now, with the "Photos coming soon"
  // picture on each item until its photos can be read (user, 4 Dec 2026).
  { slug: 'silver-lake', name: 'Silver Lake', room: 'bedroom', description: null, published: true, soon: true },
  { slug: 'silver-lake-living', name: 'Silver Lake', room: 'living', description: 'A sofa and armchair framed in sculpted dark wood, with deep, soft seats. Made for the room people actually sit in.', published: true, soon: true },
  { slug: 'silver-lake-dining', name: 'Silver Lake', room: 'dining', description: null, published: true, soon: true },
  // Encinal (EN-…): bedroom, living and dining, for the 22 Dec 2026 release (branch encinal, 19 Dec 2026). Last in the
  // list, after Silver Lake. Its photo links are Google Photos albums, so no soon picture is needed. Copy is a draft
  // written from the renders, for EJO's review. The dining mirror is EN-901 in the sheet (19 Dec 2026).
  { slug: 'encinal', name: 'Encinal', room: 'bedroom', description: 'A dark timber bed with softly rounded corners framing a padded headboard, with a night table, six-drawer dresser and tall boy to match.', published: true },
  { slug: 'encinal-living', name: 'Encinal', room: 'living', description: 'A deep upholstered sofa and a rounded arm chair, with a coffee table in the same dark timber as the bedroom.', published: true },
  { slug: 'encinal-dining', name: 'Encinal', room: 'dining', description: 'A dark timber dining table with upholstered dining chairs, a credenza and a wall mirror with the same softly rounded corners.', published: true },
  { slug: 'brentwood', name: 'Brentwood', room: 'bedroom', description: null, published: false },
];

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const SOON = '/placeholders/coming-soon.webp';

// An item's pictures in the order the site expects: its room shot, then front, perspective and detail. In a soon room an
// item without a readable product photo takes the "Photos coming soon" picture (and as its room shot too, if it has none).
function itemPictures(it: ContentItem, soon = false): NonNullable<Collection['gallery']> {
  const p = { ...it.photos };
  if (soon && !p.front && !p.perspective && !p.detail) { p.front = SOON; p.room ??= SOON; }
  // The same photo linked in two columns (e.g. RM 1 LINK and IT P LINK) is shown once, in its first place
  const seen = new Set<string>(p.room ? [p.room] : []);
  const product = [p.front, p.perspective, p.detail, p.back].filter((s): s is string => !!s && !seen.has(s) && !!seen.add(s));
  return [
    ...(p.room ? [{ src: p.room, name: it.name, folder: it.folder, cover: true }] : []),
    ...product.map((src, i) => ({ src, name: it.name, folder: it.folder, front: i === 0 })),
  ];
}

// The rooms the site shows: the list above, with the released collections' rooms in the place of their own
function shownEntries(): Entry[] {
  const feed: Entry[] = (content.rooms ?? []).map((r) => ({ ...r, published: true }));
  const released = new Set(feed.map((r) => slugify(r.name)));
  const known = collectionEntries.flatMap((c) => released.has(slugify(c.name)) ? feed.filter((r) => r.slug === c.slug) : c.published ? [c] : []);
  return [...known, ...feed.filter((r) => !known.includes(r))];
}

// A published room with no items in the sheet yet (no photo links, e.g. a new collection before its photos) is left out
// everywhere, the tracker's "Opens on" list included, until its first item arrives.
const itemsOf = (c: Entry) => content.items.filter((it) => slugify(it.collection) === slugify(c.name) && it.room === c.room);

export function staticCollections(): Collection[] {
  return shownEntries()
    .filter((c) => itemsOf(c).length > 0)
    .map((c, i) => {
      const items = itemsOf(c);
      const gallery = items.flatMap((it) => itemPictures(it, c.soon));
      // A soon room (Silver Lake) without an LP 1 LINK: its first real room shot (RM 1 LINK) is the landing page hero,
      // so every room of the new collection shows there (user, 4 Dec 2026)
      const hero = content.heroes[`${slugify(c.name)}/${c.room}`]
        ?? (c.soon ? gallery.find((g) => g.cover && g.src !== SOON)?.src : undefined) ?? null;
      // The finishes the room's items come in (FINISH 1–4), in sheet order; the photos show none in particular
      const woods = [...new Set(items.flatMap((it) => it.finishes.map((f) => f.name)))];
      return {
        id: c.slug,
        slug: c.slug,
        name: c.name,
        room: c.room,
        description: c.description,
        // Without a room shot (LP 1 LINK, or RM 1 LINK in a soon room) the first photo stands in
        hero_image_path: hero ?? gallery.find((g) => !g.cover)?.src ?? null,
        hero_is_room: !!hero,
        gallery,
        woods,
        sort_order: i + 1,
      };
    });
}
