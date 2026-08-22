/**
 * Build the copies of the archive that the site actually serves.
 *
 * Nothing on the site ever points at an uploaded file. Every <img> reads a
 * derivative built here, and there are two:
 *
 *   /archive/sm/<name>.jpg    600px — the wall, on every device
 *   /archive/lg/<name>.jpg   1600px — the record view, and social cards
 *
 * That indirection is the whole point, and it is worth stating plainly because
 * it used to be the other way round.
 *
 * The demo archive is 800px files of about 100KB, so for a long time the sizing
 * question looked settled. It was not: the CMS accepts up to 8MB and commits
 * whatever the owner picked, untouched — which is a 4000px photograph straight
 * off a phone. The wall then mounted twenty-odd of those, the desktop warm-decode
 * held forty more, and a browser holds a decoded bitmap at four bytes a pixel
 * whatever size it is drawn at. Forty 4000x3000 photographs is about 1.9GB of
 * bitmap for frames two inches across. That is not a slow page, it is a dead tab,
 * and no owner could have known they had caused it.
 *
 * Serving only derivatives fixes three things at once:
 *
 *   - the size of a photograph on the wall no longer depends on what was
 *     uploaded;
 *   - the format does not either. An iPhone export is HEIC, which no browser
 *     can display; sharp decodes it here and writes JPEG, so it simply works.
 *   - the extension is always .jpg, so the URL rewrite in device.ts is a
 *     deterministic string operation with nothing to look up.
 *
 * This runs as part of `npm run build`. It used to be a separate step the README
 * had to insist on, and the failure it invited was a bad one: the owner uploads
 * a photograph, checks it on the laptop they uploaded it from, sees it hanging
 * correctly, and never learns that every phone shows an empty frame in its place.
 *
 *   npm run thumbnails    (still works on its own)
 *
 * Run from the project root. Safe to re-run; it skips work already done.
 */
import sharp from 'sharp';
import { readFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The two derivatives, and what decides their width.
 *
 * `sm` — a frame on the wall is about 208 CSS px across. At three device pixels
 * per point that is 624, and phones are the only things with screens that dense.
 * One size covers every device, so the wall no longer branches on pointer type.
 *
 * `lg` — the record view fills the screen. 1600 covers a laptop at 2x and a
 * desktop at 1x with room to spare, and costs about 7MB of bitmap for the one
 * photograph that is open at a time.
 */
const SIZES = { sm: 600, lg: 1600 };
const QUALITY = { sm: 76, lg: 82 };

const SRC = join('public', 'archive');

const bytes = (n) => (n / 1048576).toFixed(2) + 'MB';
const bitmap = (w, h) => (w * h * 4) / 1048576;

/**
 * The naming rule, which device.ts implements again in TypeScript.
 *
 * If you change it here, change it there. It is deliberately trivial — a
 * directory and a fixed extension — so that the two can be checked against each
 * other by reading them, and so that no page ever has to ask what format a
 * photograph was uploaded in.
 */
const derivativeName = (file) => file.replace(/\.[^./]+$/, '') + '.jpg';

const ALBUM = join('public', 'content', 'album.json');

let album;
try {
  album = JSON.parse(readFileSync(ALBUM, 'utf8'));
} catch (err) {
  // A malformed album.json cannot be recovered from and is not something an
  // owner can cause through the form, so this one is still fatal.
  console.error(`Could not read ${ALBUM}: ${err.message}`);
  process.exit(1);
}

const photographs = Array.isArray(album) ? album : (album?.photographs ?? []);
const records = Array.isArray(photographs) ? photographs : [];

const archived = (u) => typeof u === 'string' && u.startsWith('/archive/');

/**
 * What each file is needed at.
 *
 * A print on the wall needs both sizes. A detail image only ever appears inside
 * an open record, so it needs `lg` alone — building a 600px copy of one would be
 * work that nothing ever requests. Deduplicated, because two records are allowed
 * to hang the same print.
 */
const wanted = new Map();
const need = (url, size) => {
  if (!archived(url)) return;
  const file = url.split('/').pop();
  if (!wanted.has(file)) wanted.set(file, new Set());
  wanted.get(file).add(size);
};

for (const m of records) {
  need(m?.primaryImageUrl, 'sm');
  need(m?.primaryImageUrl, 'lg');
  for (const g of Array.isArray(m?.gallery) ? m.gallery : []) need(g?.url, 'lg');
}

// An empty album is a legitimate state — an owner who has just cleared the demo
// content and not yet uploaded anything — so it is not a build failure.
if (!wanted.size) {
  console.log(`\n  No prints in ${ALBUM}. Nothing to resize.\n`);
  process.exit(0);
}

for (const dir of Object.keys(SIZES)) mkdirSync(join(SRC, dir), { recursive: true });

let inBytes = 0, inPixels = 0, wallPixels = 0, done = 0, reused = 0;
const sizeBytes = { sm: 0, lg: 0 };
const missing = [];
const unreadable = [];

for (const [file, sizes] of wanted) {
  const from = join(SRC, file);

  if (!existsSync(from)) { missing.push(file); continue; }

  /*
    One bad file must not take the site down with it.

    This loop used to be unguarded, and sharp throws on anything it cannot
    decode. That threw out of the module, failed `npm run build`, and Cloudflare
    went on serving the last good deploy — so from the owner's side they saved a
    change, waited, and nothing happened. Ever. With no error anywhere they could
    see it, and the handbook's only advice for that being "wait five minutes,
    then ask".

    A photograph that cannot be read is one empty frame, which the wall already
    has words for. It is not worth an album that can no longer be edited.
  */
  try {
    const srcStat = statSync(from);
    const before = await sharp(from, { failOn: 'none' }).metadata();

    for (const size of sizes) {
      const to = join(SRC, size, derivativeName(file));

      // Skip what is already built from this exact file. The build machine
      // starts clean every time, so this is for the dev server, which runs the
      // resize on every start.
      if (existsSync(to) && statSync(to).mtimeMs >= srcStat.mtimeMs) {
        sizeBytes[size] += statSync(to).size;
        // Measured even when the work is skipped, so a re-run reports the same
        // summary as the run that built it — otherwise the second `npm run dev`
        // of the day claims the wall costs no memory at all.
        if (size === 'sm') {
          const kept = await sharp(to).metadata();
          wallPixels += bitmap(kept.width, kept.height);
        }
        reused++;
        continue;
      }

      await sharp(from, { failOn: 'none' })
        // Honour EXIF orientation. A photograph off a phone is rarely stored
        // upright, and resizing without this bakes the sideways version in.
        .rotate()
        .resize({ width: SIZES[size], withoutEnlargement: true })
        .jpeg({ quality: QUALITY[size], progressive: true, mozjpeg: true })
        .toFile(to);

      const after = await sharp(to).metadata();
      sizeBytes[size] += statSync(to).size;
      if (size === 'sm') wallPixels += bitmap(after.width, after.height);
      done++;
    }

    inBytes += srcStat.size;
    inPixels += bitmap(before.width ?? 0, before.height ?? 0);
  } catch (err) {
    unreadable.push(`${file} (${String(err.message).split('\n')[0]})`);
  }
}

console.log(`\n  ${done} copies written under ${SRC}` +
            (reused ? `, ${reused} already current` : ''));

if (missing.length) {
  console.log(`\n  NOT IN ${SRC} — these frames will read "Plate Missing":`);
  for (const f of missing) console.log(`    ${f}`);
}
if (unreadable.length) {
  console.log('\n  COULD NOT BE READ — these frames will read "Plate Missing".');
  console.log('  The build carries on; replace them in the editor and save again.');
  for (const f of unreadable) console.log(`    ${f}`);
}

/*
  Reported against the wall copies alone, because that is what a visit costs.

  The obvious summary — everything uploaded against everything written — is
  worse than useless here: it adds the record copies, which are fetched one at a
  time and only for a photograph somebody chose to open, to the wall copies,
  which are fetched by the dozen before anything can be drawn. On the demo
  archive, where the uploads are already 800px and the 1600px copy is a re-encode
  of the same pixels, that arithmetic reported the build as making things 28%
  *bigger*. The number that matters is the one on the left of the second column.
*/
if (inPixels > 0) {
  const pct = (a, b) => `${Math.round((1 - a / b) * 100)}% less`;
  console.log('');
  console.log('                       uploaded       wall      record');
  console.log(`  bytes on disk   ${bytes(inBytes).padStart(10)} ${bytes(sizeBytes.sm).padStart(10)} ` +
              `${bytes(sizeBytes.lg).padStart(11)}    ${pct(sizeBytes.sm, inBytes)} to draw the wall`);
  console.log(`  decoded bitmap  ${(inPixels.toFixed(0) + 'MB').padStart(10)} ${(wallPixels.toFixed(0) + 'MB').padStart(10)}` +
              `${''.padStart(11)}    ${pct(wallPixels, inPixels)} to hold it`);
}
console.log('');
