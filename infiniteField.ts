import { Memory } from './types';

/**
 * The infinite canvas.
 *
 * The field is an unbounded 2D lattice of cells. Nothing is stored per cell —
 * which photograph hangs there, how far it leans, how deep it sits are all
 * derived from the cell's integer coordinates by hashing. The canvas is
 * therefore endless in every direction, costs nothing to "generate", and looks
 * identical every time you wander back to a place you have already been.
 *
 * Only the cells currently inside the viewport are ever mounted.
 */

export const CARD_W = 256;
/** aspect-[4/5] plate (320) + the caption block, allowing the subtitle to
 *  wrap to a second line on the longer captions (~52). */
export const CARD_H = 372;

/**
 * Layout invariant: spacing must stay larger than the card's real footprint or
 * neighbouring frames collide. One uniform gutter on both axes, so the wall
 * reads as a single fabric rather than as rows. Perspective scales positions
 * and sizes together, so this ratio holds identically at every zoom.
 */
const GUTTER = 56;
export const CELL_W = CARD_W + GUTTER; // 312
export const CELL_H = CARD_H + GUTTER; // 412

/** Must match the `perspective` on .perspective-container in index.html. */
export const PERSPECTIVE = 2500;

/**
 * The most, in world pixels, that the cursor-lean may slide a frame sideways.
 *
 * The lean is a rotation of the whole field, and a rotation moves a frame by
 * roughly its depth times the sine of the angle. At reading distance that is a
 * few dozen pixels of parallax. Zoomed out, where frames sit thousands of
 * pixels deep, a fixed twelve degrees threw them further than the screen is
 * wide — which is how frames ended up drawn nowhere near where the culling
 * maths thought they were. Fixing the displacement instead of the angle keeps
 * the effect identical up close and quietly folds it away as you pull back.
 */
export const GAZE_SWING = 60;

/**
 * Rows run continuously, with no space between one group of three and the next.
 * The three-row band survives as a *rhythm* — every third row is staggered
 * sideways, exactly as the original middle row was — not as a gap in the wall.
 * An opening anywhere would break the field into pieces at some zoom or
 * position, and the wall has to stay unified at all of them.
 */
export const ROWS_PER_BAND = 3;
export const BAND_PITCH = ROWS_PER_BAND * CELL_H;

/** Ceiling on how far the mounted range may reach, in cells either side of the
 *  camera. Bounds the frame count at the widest zoom. */
const MAX_REACH_I = 6;
const MAX_REACH_J = 4;

/**
 * The recycler's period.
 *
 * A frame's React key is its cell coordinate folded onto this grid, so a card
 * leaving the window and a card entering it land on the same key and React
 * reuses the element instead of tearing down nine nodes and building nine more.
 * Crossing a cell boundary used to do that five times at once, on the main
 * thread, mid-drag — the 100-180ms blocks that only ever appeared in the album,
 * which is the only view that virtualises.
 *
 * Must exceed the widest window or two live cells would collide on one key:
 * 2*6+1 = 13 columns and 2*4+1 = 9 rows, against 16 and 12 here.
 *
 * Fixed rather than derived from the window, so the wider range built for a
 * view transition keys identically to the normal one — otherwise every
 * transition would end by remounting the whole field.
 */
const SLOT_I = 16;
const SLOT_J = 12;

export interface Cell {
  key: string;
  i: number;
  j: number;
  worldX: number;
  worldY: number;
  member: Memory;
  rotate: number;
  zShift: number;
}

export interface CellRange {
  i0: number;
  i1: number;
  j0: number;
  j1: number;
}

/**
 * How photographs are laid onto the lattice.
 *
 * 'album'         scatters them to hold twins as far apart as the pool allows,
 *                 with every third row nudged sideways so the wall reads as
 *                 masonry.
 * 'chronological' turns the wall on its side: time runs DOWN, one row per step,
 *                 so every column is a timeline you read top to bottom. The
 *                 stagger is dropped so columns align into clean vertical
 *                 tracks, and columns are offset by a stride that keeps twins
 *                 apart. Dragging down walks forward through the years.
 */
export type Ordering = 'album' | 'chronological';

/**
 * xorshift-multiply integer hash. Deterministic for a given (i, j), so a frame
 * keeps the same photograph and the same tilt however many times the viewport
 * scrolls past it. Math.imul keeps the multiplies in 32-bit range.
 */
const hash2 = (i: number, j: number, salt: number): number => {
  let h =
    Math.imul(i | 0, 0x27d4eb2d) ^
    Math.imul(j | 0, 0x165667b1) ^
    Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x2545f491);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2d);
  return (h ^ (h >>> 16)) >>> 0;
};

const rand01 = (i: number, j: number, salt: number) => hash2(i, j, salt) / 4294967296;

const coprime = (a: number, b: number) => {
  while (b) { const t = a % b; a = b; b = t; }
  return a === 1;
};

/**
 * Choose the assignment lattice.
 *
 * Cell (i, j) shows photograph (i*A + j*B) mod N. Two cells therefore show the
 * same photograph exactly when A*di + B*dj is a multiple of N — so the repeats
 * of any one picture form a sublattice of index N, and the shortest vector of
 * that sublattice IS the closest two twins can ever be.
 *
 * A plain hash gave no such guarantee: it is uniform random per cell, so
 * neighbours collided freely and the same photograph could land three times in
 * one row. Searching A and B for the longest shortest-vector pushes every
 * duplicate as far from its twin as the pool size allows. With 30 photographs
 * and ~48 frames on screen repeats are unavoidable — but never adjacent.
 *
 * Distance is measured in world pixels, not cell counts, because cells are
 * taller than they are wide.
 */
/**
 * How many (A, B) pairs the search may try.
 *
 * The search is O(φ(n)²·n) and it runs on the main thread, synchronously, on
 * the first render — so its cost is the cost of the album appearing at all. That
 * was free to ignore when N was a constant thirty and the whole thing took under
 * a millisecond. It is not free now that the album is a file somebody edits:
 * exhaustively, 150 photographs takes ~30ms, 300 takes ~210ms, and 500 takes
 * over two seconds of frozen tab.
 *
 * Past this many pairs the candidates are sampled evenly across the coprime
 * range rather than enumerated. It is a worse lattice than the exhaustive
 * answer, very slightly, and it is reached only by an album far larger than the
 * one this layout is meant to hold — at which point a marginally shorter
 * distance between two copies of the same print is not the problem to solve.
 * The point is that no album can lock the browser before drawing anything.
 */
const PAIR_BUDGET = 4096;

/** An evenly spread subset, so the sample still spans the whole range. */
const spread = (values: number[], limit: number) => {
  if (values.length <= limit) return values;
  const step = values.length / limit;
  const out: number[] = [];
  for (let k = 0; k < limit; k++) out.push(values[Math.floor(k * step)]);
  return out;
};

const chooseLattice = (n: number) => {
  const R = Math.ceil(Math.sqrt(n)) + 2;

  const coprimes: number[] = [];
  for (let A = 1; A < n; A++) if (coprime(A, n)) coprimes.push(A);

  // n < 2 has no coprime residue to build a lattice from. Every cell shows the
  // same photograph, so every copy is adjacent and the distance is zero — which
  // is the truth, where the old -1 became a NaN nobody was reading.
  if (!coprimes.length) return { A: 1, B: 1, d: 0 };

  const candidates = coprimes.length ** 2 > PAIR_BUDGET
    ? spread(coprimes, Math.floor(Math.sqrt(PAIR_BUDGET)))
    : coprimes;

  let best = { A: candidates[0], B: candidates[0], d: -1 };
  for (const A of candidates) {
    for (const B of candidates) {
      let min = Infinity;
      for (let di = -R; di <= R; di++) {
        for (let dj = -R; dj <= R; dj++) {
          if (!di && !dj) continue;
          if ((((A * di + B * dj) % n) + n) % n !== 0) continue;
          const d = (di * CELL_W) ** 2 + (dj * CELL_H) ** 2;
          if (d < min) min = d;
        }
      }
      if (min > best.d) best = { A, B, d: min };
    }
  }
  return best;
};

/** Keyed on N, which now changes whenever the album is edited. */
let latticeCache = { n: -1, A: 1, B: 1, d: 0 };
const latticeFor = (n: number) => {
  if (latticeCache.n !== n) latticeCache = { n, ...chooseLattice(n) };
  return latticeCache;
};

/** Shortest world-pixel distance between two frames showing the same photo. */
export const duplicateSpacing = (n: number) => Math.sqrt(latticeFor(n).d);

/** Floors toward -infinity so the rhythm above the origin matches the one below. */
const bandOf = (j: number) => Math.floor(j / ROWS_PER_BAND);

/** Position within the group of three, as the original layout numbered it. */
const rowInBand = (j: number) => j - bandOf(j) * ROWS_PER_BAND - 1;

const wrap = (v: number, n: number) => ((v % n) + n) % n;

/**
 * In the vertical view a row IS a step through time, so B is pinned to 1 and
 * only the column stride is free. Search it for the longest shortest-vector,
 * exactly as the album lattice does, so the timeline reads cleanly downward
 * without letting twins drift together sideways.
 */
const chooseStride = (n: number) => {
  const R = Math.ceil(Math.sqrt(n)) + 2;
  let best = { C: 1, d: -1 };
  for (let C = 1; C < n; C++) {
    if (!coprime(C, n)) continue;
    let min = Infinity;
    for (let di = -R; di <= R; di++) {
      const r = wrap(-C * di, n);
      for (const dj of [r, r - n]) {
        if (!di && !dj) continue;
        const d = (di * CELL_W) ** 2 + (dj * CELL_H) ** 2;
        if (d < min) min = d;
      }
    }
    if (min > best.d) best = { C, d: min };
  }
  return best;
};

let strideCache = { n: -1, C: 1, d: 0 };
const strideFor = (n: number) => {
  if (strideCache.n !== n) strideCache = { n, ...chooseStride(n) };
  return strideCache;
};

/**
 * `shift` rotates the whole assignment by a constant. Every guarantee the
 * lattice makes is about *differences* between cells, so a constant leaves all
 * of them intact — which is what lets the album be re-hung around whichever
 * photograph a transition needs to keep still. See `alignAlbum`.
 */
const slotFor = (i: number, j: number, n: number, order: Ordering, shift = 0) => {
  // Time runs down: j + 1 is the next photograph in the album.
  if (order === 'chronological') return wrap(j + i * strideFor(n).C + shift, n);
  const { A, B } = latticeFor(n);
  return wrap(i * A + j * B + shift, n);
};

export const buildCell = (
  i: number,
  j: number,
  memories: Memory[],
  order: Ordering = 'album',
  shift = 0,
): Cell => {
  // An empty album used to be unreachable, because the album was a literal in
  // the source. It is a file an owner edits now, and clearing it out is a normal
  // thing to do on the first day. `wrap(v, 0)` is NaN, `memories[NaN]` is
  // undefined, and PhotoCard reads `.primaryImageUrl` off it and throws — so the
  // whole page would go white rather than showing an empty wall.
  //
  // buildCells guards this already; the guard lives here too so it holds for any
  // caller, not just the one that happens to have it today.
  if (!memories.length) {
    throw new Error('buildCell: the album is empty. Call buildCells, which returns [].');
  }

  const row = rowInBand(j);
  const slot = slotFor(i, j, memories.length, order, shift);
  return {
    // A recycler slot, not an address. Two cells can only share this if they
    // are more than a window apart, in which case they are never both mounted.
    key: `${wrap(i, SLOT_I)}:${wrap(j, SLOT_J)}`,
    i,
    j,
    // Album view nudges every third row right, so the wall interlocks as
    // masonry. The vertical view drops the stagger entirely — columns line up
    // into straight tracks you can follow down through the years.
    worldX: i * CELL_W + (order === 'album' && row === 0 ? CELL_W * 0.2 : 0),
    worldY: (j - 1) * CELL_H,
    member: memories[slot],
    rotate: (rand01(i, j, 2) - 0.5) * 3,
    // Real depth variation between neighbours: makes the field feel volumetric
    // and gives the browser's 3D sorting something to sort by.
    zShift: (rand01(i, j, 3) - 0.5) * 120,
  };
};

/**
 * Which cells the camera can currently see.
 *
 * Allocates nothing, so it is cheap to call on every frame — the caller
 * compares the returned range against the last one and only rebuilds the
 * mounted set when the camera actually crosses a cell boundary.
 */
export const visibleRange = (
  camX: number,
  camY: number,
  camZ: number,
  viewW: number,
  viewH: number,
): CellRange => {
  // Frames sit at depth -camZ, and perspective draws them
  // PERSPECTIVE / (PERSPECTIVE - z) times their world size — so the span of
  // world the screen covers shrinks by exactly that factor.
  const projection = Math.max(0.25, PERSPECTIVE / Math.max(400, PERSPECTIVE + camZ));

  // How far out a card can be and still put any part of itself on screen: the
  // half viewport in world units, plus its own half width.
  const halfW = viewW / 2 / projection + CARD_W / 2;
  const halfH = viewH / 2 / projection + CARD_H / 2;

  const ci = Math.round(camX / CELL_W);
  const cj = Math.round(camY / CELL_H) + 1; // worldY is (j - 1) * CELL_H

  /**
   * Reach, in cells either side — NOT a span split with `>> 1`.
   *
   * A span is a count, and halving an even one gives a range that is a whole
   * cell longer on one side than the other. At phone width the span came out at
   * 4, which mounted two columns of lead to the left and one pixel of lead to
   * the right: dragging that way, a frame was created at the moment it was
   * already needed, and the fetch and decode happened in view. That is the
   * "appears late" — it was a rounding artefact, not a loading problem.
   *
   * A whole cell of slack, and it has two jobs.
   *
   * Half of it is the camera's own drift: the range is rebuilt only when the
   * camera crosses a cell boundary, so between rebuilds it sits up to half a
   * cell from where this was measured, and the reach has to have covered that
   * in advance.
   *
   * The other half is clearance for the recycler. A cell entering the range
   * takes over a mounted frame's element and swaps its photograph, so the edge
   * of the range has to sit comfortably OUTSIDE the edge of the paint — see the
   * cull in PhotoCard. At half a cell it did not: at maximum zoom-out the
   * outermost row cleared the paint boundary by ten pixels, and on a larger
   * phone at rest it was a hundred pixels INSIDE it. Frames were being handed
   * to new photographs while still on screen, which reads as edge frames
   * blinking out and back as you reverse direction.
   *
   * This costs mounted frames, not painted ones — the cull is unchanged, so
   * compositing is unaffected, and the recycler makes the extra mounts cheap.
   */
  const reachI = Math.min(MAX_REACH_I, Math.ceil(halfW / CELL_W + 1));
  const reachJ = Math.min(MAX_REACH_J, Math.ceil(halfH / CELL_H + 1));

  return { i0: ci - reachI, i1: ci + reachI, j0: cj - reachJ, j1: cj + reachJ };
};

export const rangeKey = (r: CellRange) => `${r.i0}:${r.i1}:${r.j0}:${r.j1}`;

/**
 * Crossing a cell boundary rebuilds the mounted range, but most of that range
 * is the same cells as a moment ago. Passing a cache preserves their object
 * identity so React.memo holds and only the newly-entered frames re-render.
 */
export const buildCells = (
  r: CellRange,
  memories: Memory[],
  cache?: Map<string, Cell>,
  order: Ordering = 'album',
  shift = 0,
): Cell[] => {
  if (!memories.length) return [];
  const cells: Cell[] = [];
  for (let i = r.i0; i <= r.i1; i++) {
    for (let j = r.j0; j <= r.j1; j++) {
      const key = `${i}:${j}`;
      let cell = cache?.get(key);
      if (!cell) {
        cell = buildCell(i, j, memories, order, shift);
        cache?.set(key, cell);
      }
      cells.push(cell);
    }
  }
  return cells;
};

/* ------------------------------------------------------------------------ *
 *  The vertical timeline
 *
 *  A different layout entirely, not a reshuffle of the lattice. Each year is a
 *  horizontal lane; the lanes stack downward newest-first, so panning down the
 *  canvas walks backwards through the album. Content here is finite — a year
 *  holds the photographs it holds — so nothing wraps and nothing repeats.
 * ------------------------------------------------------------------------ */

/** Vertical distance between one year's centreline and the next. */
export const YEAR_PITCH = CARD_H + 128;

/**
 * The timeline has no fixed address in the world.
 *
 * It is a finite artefact of thirty photographs, not a region of the canvas, so
 * it can be laid down wherever a transition needs it — around the print the
 * viewer is already looking at, so the camera has nothing to cross.
 */
export interface Origin { x: number; y: number }

export interface YearBand {
  year: number;
  members: Memory[];
  /** World Y of this lane's centreline — the vertical snap waypoint. */
  centreY: number;
  /** World X of this lane's first photograph. */
  originX: number;
}

/** Newest year first, so panning down the canvas moves back through time. */
export const buildBands = (memories: Memory[], origin: Origin = { x: 0, y: 0 }): YearBand[] => {
  const groups = new Map<number, Memory[]>();
  for (const m of memories) {
    const y = Math.floor(dateKey(m.date) / 100);
    if (!groups.has(y)) groups.set(y, []);
    groups.get(y)!.push(m);
  }
  return [...groups.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, items], k) => ({
      year,
      members: items.sort((a, b) => dateKey(a.date) - dateKey(b.date)),
      centreY: k * YEAR_PITCH + origin.y,
      originX: origin.x,
    }));
};

/**
 * Every frame in the timeline. The whole album is only ~30 photographs, so
 * there is nothing to virtualise — PhotoCard already fades anything beyond the
 * viewport, and mounting the lot keeps lane transitions seamless.
 */
export const bandCells = (bands: YearBand[]): Cell[] => {
  const cells: Cell[] = [];
  bands.forEach((band, k) => {
    band.members.forEach((member, p) => {
      cells.push({
        key: `y${band.year}:${p}`,
        i: p,
        j: k,
        worldX: p * CELL_W + band.originX,
        worldY: band.centreY,
        member,
        rotate: (rand01(k, p, 2) - 0.5) * 2,
        zShift: (rand01(k, p, 3) - 0.5) * 80,
      });
    });
  });
  return cells;
};

/** The lane whose centreline the camera is nearest — drives snapping and the badge. */
export const nearestBand = (bands: YearBand[], camY: number) => {
  let best = 0;
  for (let k = 1; k < bands.length; k++) {
    if (Math.abs(bands[k].centreY - camY) < Math.abs(bands[best].centreY - camY)) best = k;
  }
  return best;
};

/* ------------------------------------------------------------------------ *
 *  Morphing between the two layouts
 *
 *  Changing the order does not change the page. The prints already on the wall
 *  are the prints that end up in the timeline, so each one travels from where
 *  it hangs to where it belongs — and the composition re-sorts itself in front
 *  of you rather than being swapped out behind a cut.
 * ------------------------------------------------------------------------ */

/** Where the camera is, or is going. */
export interface Pose { x: number; y: number; z: number }

export const MORPH_DURATION = 1.5;

/** Share of the transition any one card spends moving. */
export const MORPH_SPAN = 0.6;

/**
 * Arriving prints approach from depth, so they begin smaller than they end and
 * a print whose place is off the edge of the screen can still start on it. The
 * arriving album is built this much wider to cover that.
 */
export const MORPH_VIEW = 1.3;

/** How far a departing print travels toward the viewer before it is past. */
const LEAVE_Z = 1250;

/** How far an arriving print rises out of the depth of the field. */
const ENTER_Z = 1500;

export interface StageCard extends Cell {
  /** Cell.worldX/worldY/rotate/zShift are where this card starts. */
  toX: number;
  toY: number;
  toRotate: number;
  toZShift: number;
  /** Fraction of the morph this card waits before it sets off. */
  delay: number;
  /** How far it arcs toward the viewer at the midpoint of its flight. */
  lift: number;
  /** Degrees of extra lean while it is airborne. */
  sway: number;
  /** Copies bloom in; the prints they were copied from collapse out. */
  fade: 'in' | 'out' | null;
}

const unit = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * The house curve as a plain function. The morph interpolates geometry by hand
 * — one progress value drives every card — so it needs the easing in JS rather
 * than as an animation option.
 */
const cubicBezier = (x1: number, y1: number, x2: number, y2: number) => {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let k = 0; k < 8; k++) {
      const err = sampleX(t) - x;
      if (Math.abs(err) < 1e-5) break;
      const slope = slopeX(t);
      if (Math.abs(slope) < 1e-6) break;
      t -= err / slope;
    }
    return ((ay * t + by) * t + cy) * t;
  };
};

export const easeLuxe = cubicBezier(0.22, 1, 0.36, 1);

/** Cards are objects: they take a moment to get going, and a long time to stop. */
export const easeCard = cubicBezier(0.5, 0, 0.18, 1);

/** The camera is heavier still, and eases at both ends of its move. */
export const easeGlide = cubicBezier(0.6, 0, 0.35, 1);

export interface Flight {
  src: Pose;
  dst: Pose;
}

/**
 * Where the camera is at progress p.
 *
 * It does not travel sideways. Both views are laid out so that the photograph
 * being used as the hinge occupies the same world coordinates before and after,
 * which leaves the camera nothing to cross — see `alignBands` and `alignAlbum`.
 * All that is left is the change of reading depth, if the album was zoomed.
 *
 * The previous version flew the camera between the two layouts and had to
 * withdraw to about 0.5x to make the journey watchable, because sorting thirty
 * photographs into eighteen years genuinely moves them thousands of pixels. It
 * worked, but every transition became a two-second expedition. Holding the
 * camera still is what makes this one quiet.
 */
export const morphPose = (f: Flight, p: number): Pose => {
  const e = easeGlide(unit(p));
  return {
    x: f.src.x + (f.dst.x - f.src.x) * e,
    y: f.src.y + (f.dst.y - f.src.y) * e,
    z: f.src.z + (f.dst.z - f.src.z) * e,
  };
};

/**
 * The hinge: the print nearest the middle of the screen, which is the one being
 * looked at and therefore the one that must not move.
 */
export const hingeOf = (cells: Cell[], pose: Pose): Cell | null =>
  cells.reduce<Cell | null>((best, c) => {
    if (!best) return c;
    const d = Math.hypot(c.worldX - pose.x, c.worldY - pose.y);
    return d < Math.hypot(best.worldX - pose.x, best.worldY - pose.y) ? c : best;
  }, null);

/**
 * Where to put the timeline so that `hinge`'s own year-slot lands exactly on
 * the wall where the hinge is already hanging.
 *
 * The timeline is a finite artefact with no fixed address, so it can simply be
 * built around the photograph the viewer is looking at.
 */
export const alignBands = (memories: Memory[], hinge: Cell): Origin => {
  const canonical = bandCells(buildBands(memories));
  const slot = canonical.find((c) => c.member === hinge.member);
  if (!slot) return { x: 0, y: 0 };
  return { x: hinge.worldX - slot.worldX, y: hinge.worldY - slot.worldY };
};

/**
 * The same trick in the other direction.
 *
 * The album lattice IS the world and cannot be moved, but which photograph
 * hangs in which cell is arbitrary — so the assignment is rotated instead,
 * until the cell nearest the camera is showing the hinge. A constant rotation
 * is invisible to everything the lattice guarantees: the repeats of a print
 * still form the same sublattice, still the same distance apart.
 */
export const alignAlbum = (memories: Memory[], hinge: Cell): number => {
  const n = memories.length;
  if (!n) return 0;
  // The lattice cell closest to where the hinge is hanging right now. It cannot
  // be an exact match — the album is on a grid and the timeline is not — so the
  // hinge has a short distance left to glide, at most half a cell.
  const i = Math.round(hinge.worldX / CELL_W);
  const j = Math.round(hinge.worldY / CELL_H) + 1;
  const want = memories.indexOf(hinge.member);
  return wrap(want - slotFor(i, j, n, 'album', 0), n);
};

/**
 * Plan the transition: the wall parts around the photograph you are looking at.
 *
 * One print is the hinge. It does not move, does not fade, and is not replaced
 * — it is the same photograph in both compositions, hanging in the same place,
 * and the whole change is staged around it.
 *
 * Everything else leaves by coming forward. Departing prints accelerate toward
 * the viewer and pass by; perspective magnifies them as they come, so they
 * spread outward from the hinge and off the edges of the frame under their own
 * geometry, with no sideways travel to author. Arriving prints do the reverse,
 * rising out of the depth of the field into their places.
 *
 * Nothing crosses the screen. That is the point: sorting thirty photographs by
 * year moves them thousands of pixels apart, and no amount of easing makes a
 * journey like that read as anything but a dissolve. Moving through depth
 * instead makes the same change in a fifth of the distance, and it keeps the
 * hinge in front of you the whole way — so the transition has something to be
 * about.
 */
export const planParting = (
  leaving: Cell[],
  arriving: Cell[],
  hinge: Memory,
  pose: Pose,
): StageCard[] => {
  const cards: StageCard[] = [];

  const near = (cs: Cell[]) => cs.reduce<Cell | null>((best, c) => {
    if (c.member !== hinge) return best;
    if (!best) return c;
    return Math.hypot(c.worldX - pose.x, c.worldY - pose.y) <
           Math.hypot(best.worldX - pose.x, best.worldY - pose.y) ? c : best;
  }, null);

  const held = near(leaving);
  const takes = near(arriving);

  /**
   * The hinge's path. Leaving the album it is exactly nil — the timeline is
   * laid down so the print's year-slot is where the print already hangs. Coming
   * back it is at most half a cell, because the album is on a grid the timeline
   * is not; that reads as the print settling into its place on the wall, and it
   * is the only thing in the whole transition that moves sideways.
   */
  const glide = (own: Cell, sink: number): StageCard => ({
    ...own,
    worldX: held!.worldX, worldY: held!.worldY, rotate: held!.rotate,
    zShift: held!.zShift + sink,
    toX: takes!.worldX, toY: takes!.worldY, toRotate: takes!.rotate,
    toZShift: takes!.zShift + sink,
    delay: 0, lift: 0, sway: 0, fade: null,
  });

  // The hinge is rendered twice, once out of each layout, so neither the
  // outgoing nor the incoming set has to mount or unmount it at a moment when
  // it is the one thing being watched. The two follow the same path and the
  // departing one is held a hair behind, so they read as a single print
  // throughout — and whichever one is dropped is the one nobody can see.
  if (held && takes) {
    cards.push(glide(held, -3));
    cards.push(glide(takes, 0));
  } else if (held || takes) {
    const only = (held ?? takes)!;
    cards.push({
      ...only,
      toX: only.worldX, toY: only.worldY, toRotate: only.rotate, toZShift: only.zShift,
      delay: 0, lift: 0, sway: 0, fade: null,
    });
  }

  const spread = (c: Cell) => unit(Math.hypot(c.worldX - pose.x, c.worldY - pose.y) / 1500);

  for (const c of leaving) {
    if (c === held) continue;
    cards.push({
      ...c,
      toX: c.worldX, toY: c.worldY, toRotate: c.rotate,
      toZShift: c.zShift + LEAVE_Z,
      // The wall opens from the hinge outward.
      delay: 0.22 * spread(c),
      lift: 0, sway: 0, fade: 'out',
    });
  }

  for (const c of arriving) {
    if (c === takes) continue;
    cards.push({
      ...c,
      zShift: c.zShift - ENTER_Z,
      toX: c.worldX, toY: c.worldY, toRotate: c.rotate, toZShift: c.zShift,
      // Only just behind the departure, so the two walls overlap through the
      // middle of the transition. Letting one clear before the other arrives
      // leaves a hole, and a hole is what makes a transition read as a cut.
      delay: 0.06 + 0.24 * spread(c),
      lift: 0, sway: 0, fade: 'in',
    });
  }

  return cards;
};

/** Month-and-year sort key. Dates read "July 2004"; year alone still sorts. */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export const dateKey = (date: string) => {
  const year = date.match(/\d{4}/);
  const lower = date.toLowerCase();
  const month = MONTHS.findIndex((m) => lower.includes(m));
  return (year ? parseInt(year[0], 10) : 0) * 100 + (month + 1);
};

export const byDate = (a: Memory, b: Memory) => dateKey(a.date) - dateKey(b.date);
