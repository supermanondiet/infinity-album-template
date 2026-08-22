/**
 * What the machine we are drawing on can afford, and which copy of a photograph
 * to ask for.
 *
 * The album is a 3D field: every frame while you drag, the browser re-composites
 * every mounted photograph, the dust behind them, and the grain over the top.
 * A laptop absorbs the decoration. A phone has a fraction of the fill rate and
 * three times the pixels per point, and spends them on the photographs instead.
 *
 * Read once. Pointer kind does not change under a session in any way worth
 * re-rendering the whole field for.
 */
const ask = (query: string) =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(query).matches
    : false;

/** A finger, not a cursor: no hover to serve, and a fill rate to respect. */
export const COARSE = ask('(pointer: coarse)');

export const REDUCED_MOTION = ask('(prefers-reduced-motion: reduce)');

/**
 * The site never serves an uploaded file.
 *
 * `scripts/thumbnails.mjs` writes two derivatives of every photograph and these
 * are the only things any <img> ever points at. The rule is a directory and a
 * fixed extension — mirrored from `derivativeName` in that script, and kept
 * trivial so the two can be checked against each other by reading them.
 *
 * This used to branch on pointer kind: phones got a 600px copy and everything
 * else got the stored file. That was safe only while the archive was a fixed set
 * of 800px demo images. The CMS accepts 8MB, commits it untouched, and the
 * desktop warm-decode holds forty of them — so the moment a real owner uploaded
 * real photographs, a desktop was decoding gigabytes of bitmap to draw frames
 * two inches wide. Neither the wall nor the record has any business knowing what
 * was uploaded.
 *
 * If a derivative is somehow absent — a file the build could not read, a half
 * finished deploy — the components fall back to the uploaded file before giving
 * up on the frame. Correct size first, something second, "Plate Missing" last.
 */
const derivative = (url: string, dir: 'sm' | 'lg') =>
  url.startsWith('/archive/')
    ? url.replace('/archive/', `/archive/${dir}/`).replace(/\.[^./]+$/, '') + '.jpg'
    : url;

/**
 * The copy to hang on the wall: 600px, on every device.
 *
 * A frame is about 208 CSS px across, which is 624 at the three device pixels
 * per point only a phone has. One size is enough for everything, so this no
 * longer asks what kind of screen it is drawing on.
 */
export const plate = (url: string) => derivative(url, 'sm');

/** The copy for an open record, which fills the screen. */
export const print = (url: string) => derivative(url, 'lg');
