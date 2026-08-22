import { Memory, SiteCopy } from './types';
import { DEFAULT_SITE } from './siteDefaults';

/**
 * The album is edited by its owner, not by whoever wrote this.
 *
 * Everything here assumes the JSON on disk was produced by a person in a form,
 * which means every field is optional in practice no matter what the schema
 * says. Nothing in this file throws: a record missing its caption gets an empty
 * caption, a record missing its photograph is dropped, and the wall goes up
 * regardless. The alternative — one bad entry taking down a family's album
 * until someone who can read a stack trace is available — is not a trade this
 * project can make.
 */

const str = (v: unknown, fallback = ''): string =>
  typeof v === 'string' && v.trim() ? v.trim() : fallback;

const strings = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((s) => s.trim())
    : [];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
                'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Put a date into the one shape the year bands can read.
 *
 * `dateKey` in infiniteField.ts finds a year by regex and a month by looking for
 * a three-letter name, so it reads "July 2004" and silently loses the month on
 * "2004-07-15" — every ISO date would collapse to the same point in its year and
 * the ordering inside that band would be arbitrary. A date picker writes ISO, so
 * that is exactly what the CMS will hand us. Convert here, once, rather than
 * teaching the layout about date formats.
 */
export const normaliseDate = (raw: unknown): string => {
  const s = str(raw);
  if (!s) return '';

  const iso = s.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (iso) {
    const month = parseInt(iso[2], 10);
    return month >= 1 && month <= 12 ? `${MONTHS[month - 1]} ${iso[1]}` : iso[1];
  }

  const numeric = s.match(/^(\d{1,2})[/.](\d{4})$/);
  if (numeric) {
    const month = parseInt(numeric[1], 10);
    return month >= 1 && month <= 12 ? `${MONTHS[month - 1]} ${numeric[2]}` : numeric[2];
  }

  // Already prose, or something we cannot improve on. `dateKey` will find a year
  // if there is one, and file it under the undated band if there is not.
  return s;
};

const YOUTUBE = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/;
const VIMEO = /vimeo\.com\/(?:video\/)?(\d+)/;

/**
 * Rebuild the embed URL from an extracted id rather than trusting the one we
 * were given. The field is a text box on a page the owner's whole family can be
 * shown, and "paste a link" is one of the easier things to talk somebody into;
 * an arbitrary URL reaching an iframe is not something to leave to validation
 * upstream. Anything that is not recognisably a YouTube or Vimeo video is
 * dropped, and the record falls back to the photograph.
 */
export const embedUrl = (raw: unknown): string => {
  const s = str(raw);
  if (!s) return '';

  const yt = s.match(YOUTUBE);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;

  const vim = s.match(VIMEO);
  if (vim) return `https://player.vimeo.com/video/${vim[1]}`;

  return '';
};

/**
 * `index` is the plate number printed on the frame and in the record. It used to
 * be typed by hand, which is fine for one author working through a list once and
 * a slow-acting trap for anyone editing afterwards: delete plate 014 and you
 * have a gap, duplicate a record to save typing and you have two 022s, and
 * neither is visible until someone opens the record. It is a position in a list,
 * so read it from the position in the list.
 */
const normaliseMember = (raw: any, i: number): Memory | null => {
  const primaryImageUrl = str(raw?.primaryImageUrl);
  if (!primaryImageUrl) return null;

  const alt = str(raw?.alt);

  /*
    Detail images arrive as {url, alt} pairs and are split into the two parallel
    arrays the record renders from.

    They used to be authored as two separate lists. types.ts called them parallel
    and nothing enforced it, so deleting the second image but only the second alt
    shifted every caption up by one and put the wrong words under the wrong
    photograph — quietly, and in a form where the two lists are nowhere near each
    other on screen. Pairing them at the point of entry means they cannot come
    apart.

    There is no limit on how many there may be. There used to be a `GALLERY_MAX`
    of two here, cutting the list before the record ever saw it, and it was taste
    written down as a rule rather than anything the layout required — the grid is
    two columns mapping the whole array and always would have drawn twenty. What
    the cap was really standing in for was weight: detail images are served the
    1600px copy, and twenty of those fetched on open is several megabytes and a
    great deal of decoded bitmap. That is now handled where it belongs, by lazy
    loading in the record, so the cost is per image actually scrolled to rather
    than per record opened — which holds at any count, and a count was never a
    good way to express it.
  */
  const gallery: { url: string; alt: string }[] =
    (Array.isArray(raw?.gallery) ? raw.gallery : [])
      .map((g: any) => ({ url: str(g?.url), alt: str(g?.alt) }))
      .filter((g: { url: string; alt: string }) => !!g.url);

  return {
    id: str(raw?.id, `m${i + 1}`),
    index: String(i + 1).padStart(3, '0'),
    title: str(raw?.title),
    subtitle: str(raw?.subtitle),
    date: normaliseDate(raw?.date),
    location: str(raw?.location),
    description: str(raw?.description),
    primaryImageUrl,
    alt,
    galleryUrls: gallery.map((g) => g.url),
    // Index-aligned by construction. A detail image with no words of its own
    // falls back to the description of the main photograph, which is at least
    // about the right occasion.
    galleryAlts: gallery.map((g) => g.alt || alt),
    tags: strings(raw?.tags),
    videoUrl: embedUrl(raw?.videoUrl),
  };
};

/**
 * Below seven photographs the lattice cannot keep two copies of the same print
 * off adjacent cells — at four or six they touch diagonally, and the wall reads
 * as a repeating tile instead of an archive. There is no sensible automatic
 * repair, so say so plainly and hang what we have.
 */
const MIN_FOR_LATTICE = 7;

export const normaliseAlbum = (raw: any): Memory[] => {
  // The file is `{ photographs: [...] }` — a file collection binds its fields to
  // top-level keys, so a bare array at the root has nothing to attach to. A bare
  // array is still accepted, because that is what the album was before the CMS
  // and there is no reason for that to be a breaking change.
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.photographs)
      ? raw.photographs
      : [];

  const members = list
    .map(normaliseMember)
    .filter((m): m is Memory => m !== null);

  const dropped = list.length - members.length;
  if (dropped > 0) {
    console.warn(`[album] ${dropped} record(s) skipped: no photograph set.`);
  }
  if (members.length && members.length < MIN_FOR_LATTICE) {
    console.warn(
      `[album] ${members.length} photographs. Below ${MIN_FOR_LATTICE}, copies of the ` +
      `same print can land side by side on the wall.`
    );
  }

  return members;
};

const fetchJson = async (url: string): Promise<unknown> => {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return res.json();
};

/**
 * An album, and whether the emptiness of an empty one means anything.
 *
 * This used to return a bare list, and a failed fetch returned `[]` — the same
 * value as an album an owner has genuinely cleared out. Both hang an empty wall,
 * which is right, but they want different words on it: one is worth reloading
 * and one is not. The distinction cannot be recovered downstream, so it is
 * carried out of here rather than thrown away at the only point that knows it.
 *
 * Still never throws.
 */
export interface AlbumLoad {
  members: Memory[];
  /** True if the file could not be fetched or parsed at all. */
  failed: boolean;
}

export const loadAlbum = async (): Promise<AlbumLoad> => {
  try {
    return { members: normaliseAlbum(await fetchJson('/content/album.json')), failed: false };
  } catch (err) {
    console.error('[album] could not be read.', err);
    return { members: [], failed: true };
  }
};

/**
 * Missing copy falls back field by field rather than wholesale, so a site.json
 * written before a label was added still gets the new label instead of an empty
 * string where a word should be.
 */
export const loadSite = async (): Promise<SiteCopy> => {
  try {
    /**
     * Two files, one shape.
     *
     * site.json is the handful of things an owner actually changes — the
     * album's name, its tagline, the line under the title. wording.json is the
     * label on the close button and what a screen reader says about the year
     * list: set once at handover, then never again. They are separate files so
     * that the editor can put the second one behind its own heading instead of
     * making somebody scroll past thirty of them to rename their album.
     *
     * wording.json is read second but merged first, so that an album made
     * before the split — where every key still lives in site.json — keeps
     * working untouched.
     */
    const [raw, wording] = await Promise.all([
      fetchJson('/content/site.json').catch(() => ({})) as Promise<any>,
      fetchJson('/content/wording.json').catch(() => ({})) as Promise<any>,
    ]);

    const merged = { ...raw, ...wording };

    return {
      ...DEFAULT_SITE,
      ...merged,
      views: { ...DEFAULT_SITE.views, ...raw?.views, ...wording?.views },
      nav: { ...DEFAULT_SITE.nav, ...raw?.nav, ...wording?.nav },
      card: { ...DEFAULT_SITE.card, ...raw?.card, ...wording?.card },
      record: { ...DEFAULT_SITE.record, ...raw?.record, ...wording?.record },
    };
  } catch (err) {
    console.error('[site] copy could not be read; using defaults.', err);
    return DEFAULT_SITE;
  }
};
