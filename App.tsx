import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { useMotionValue, useSpring, motion, MotionValue, PanInfo, useTransform, AnimatePresence, animate } from 'framer-motion';
import { Navigation } from './components/Navigation';
import { BackgroundParticles } from './components/BackgroundParticles';
import { PhotoCard } from './components/PhotoCard';
import { DetailDrawer } from './components/DetailDrawer';
import { TimelineSpine } from './components/TimelineSpine';
import { RecordIndex } from './components/RecordIndex';
import { EmptyAlbum } from './components/Notice';
import { loadAlbum, loadSite } from './content';
import { SiteProvider } from './SiteContext';
import { DEFAULT_SITE } from './siteDefaults';
import { COARSE, REDUCED_MOTION, plate } from './device';
import { Memory, SiteCopy } from './types';
import { Cell, StageCard, Pose, Flight, Origin, CELL_W, BAND_PITCH, PERSPECTIVE, Ordering,
         YearBand, YEAR_PITCH, GAZE_SWING, MORPH_DURATION, MORPH_VIEW, alignAlbum, alignBands, buildBands, bandCells,
         buildCells, hingeOf, morphPose, nearestBand, planParting, rangeKey,
         visibleRange } from './infiniteField';

/**
 * How near and how far the camera may get, per view.
 *
 * The album can be pushed further out because it goes on forever; the timeline
 * is thirty photographs and there is nothing out there to find. Both stay well
 * in front of the 2500px projection plane, past which the factor inverts.
 */
const ALBUM_ZOOM: [number, number] = [-1200, 2500];
const TIMELINE_ZOOM: [number, number] = [-900, 2000];

/** Past this, a release is a flick: it carries to the next cell rather than
 *  settling back onto the nearest one. Pixels per second. */
const FLICK = 450;

/** How many photographs a desktop holds decoded. See the warm-decode effect. */
const WARM_MAX = 40;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;


function App() {
  const [members, setMembers] = useState<Memory[]>([]);
  const [site, setSite] = useState<SiteCopy>(DEFAULT_SITE);
  const [activeCell, setActiveCell] = useState<Cell | null>(null);
  /**
   * A record opened by something other than a frame — a shared link, or the
   * list. There is no cell behind those: the wall may not even have the
   * photograph mounted, and on a cold load it has not been built yet.
   */
  const [linked, setLinked] = useState<Memory | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [order, setOrder] = useState<Ordering>('album');
  const [isLoading, setIsLoading] = useState(true);
  /** Distinguishes an album that could not be read from one that is empty. */
  const [albumFailed, setAlbumFailed] = useState(false);
  /** The opening hint has said its piece — on the first drag, or on a timer. */
  const [hintSpent, setHintSpent] = useState(false);

  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  /** The frames currently mounted — a moving window onto the infinite lattice. */
  const [cells, setCells] = useState<Cell[]>([]);

  /** The prints in flight while the album re-sorts itself. Null the rest of the time. */
  const [stage, setStage] = useState<StageCard[] | null>(null);
  /** Where the wall is going. The control reads this, so it never lags the flight. */
  const [heading, setHeading] = useState<Ordering | null>(null);
  const morphing = !!stage;

  /**
   * The photograph currently open, however it came to be open.
   *
   * Everything that used to ask `activeCell` whether a record was up now asks
   * this. A record reached from a link has no cell — the wall is untouched
   * behind it — and the field still has to defocus, the gestures still have to
   * be swallowed, and the year ruler still has to get out of the way.
   */
  const openMember: Memory | null = activeCell?.member ?? linked;

  /** Closes the record whichever way it was opened. */
  const closeRecord = useCallback(() => {
    setActiveCell(null);
    setLinked(null);
  }, []);

  /**
   * Where the two layouts are pinned.
   *
   * Neither view has a fixed address. The timeline is laid down around the
   * photograph the viewer is looking at, and the album's assignment is rotated
   * to hang that same photograph under the camera — so switching never asks the
   * camera to travel. Both are set by the transition that needs them.
   */
  const [bandOrigin, setBandOrigin] = useState<Origin>({ x: 0, y: 0 });
  const [albumShift, setAlbumShift] = useState(0);

  const isTimeline = order === 'chronological';

  // The timeline is a layout of its own: one lane per year, newest at the top,
  // finite content per lane. Nothing to virtualise — the whole album is ~30
  // frames, and PhotoCard already fades whatever leaves the viewport.
  //
  // Built in both views, because leaving the album needs to know where every
  // print is going before the album has stopped being the album.
  const bands = useMemo<YearBand[]>(() => buildBands(members, bandOrigin), [members, bandOrigin]);
  const timelineCells = useMemo(() => bandCells(bands), [bands]);

  /**
   * "2004–2025", read off the photographs rather than typed.
   *
   * This range was written out by hand in four places — the wordmark, the splash,
   * and both meta descriptions — back when the archive was fixed. An owner adding
   * a photograph from this year has no reason to know that a subtitle somewhere
   * needs updating to match, and would not notice for a long time if they forgot.
   * Year 0 is the undated band; it is a real band with real photographs in it,
   * but it is not a year and must not become the start of the range.
   */
  const yearRange = useMemo(() => {
    const years = bands.map((b) => b.year).filter((y) => y > 0);
    if (!years.length) return '';
    const lo = Math.min(...years);
    const hi = Math.max(...years);
    return lo === hi ? `${lo}` : `${lo}–${hi}`;
  }, [bands]);

  const dateline = yearRange ? `${site.tagline} · ${yearRange}` : site.tagline;
  const splashLine = yearRange ? `${site.siteName} · ${yearRange}` : site.siteName;

  /**
   * The timeline is finite. A year holds the photographs it holds, so the
   * camera is held to the content: it cannot be dragged off into empty paper
   * the way the album canvas allows.
   */
  const navRef = useRef<{ timeline: boolean; bands: YearBand[]; maxX: number }>({
    timeline: false, bands: [], maxX: 0,
  });

  /** Live views of state the gesture handlers need but must not re-subscribe
   *  for. Assigned during render, alongside navRef. */
  const boundsRef = useRef<{ minX: number; maxX: number; minY: number; maxY: number } | null>(null);
  const settleRef = useRef<(vx?: number, vy?: number) => void>(() => {});

  // Relative to wherever the timeline was laid down, not to the world origin.
  const bounds = useMemo(() => {
    if (!isTimeline || !bands.length) return null;
    const originX = bands[0].originX;
    return {
      minX: originX,
      maxX: originX + Math.max(0, ...bands.map((b) => (b.members.length - 1) * CELL_W)),
      minY: bands[0].centreY,
      maxY: bands[bands.length - 1].centreY,
    };
  }, [isTimeline, bands]);

  navRef.current = { timeline: isTimeline, bands, maxX: bounds?.maxX ?? 0 };
  boundsRef.current = bounds;

  const lastCameraZ = useRef(-150);
  const rangeRef = useRef('');
  const cellCache = useRef(new Map<string, Cell>());
  /** True from the moment a second finger lands until the last one lifts. */
  const pinchRef = useRef(false);
  /** What is driving the current gesture. A finger is navigated differently
   *  from a mouse, and this is per-gesture rather than per-device. */
  const touchRef = useRef(false);
  const panRef = useRef(false);
  /** Whether this gesture has travelled far enough to be a drag rather than a
   *  tap. Cleared on the next press, not on release, so a click handler firing
   *  after pointerup can still tell which it was. */
  const movedRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);

  /** Guards re-entry: a morph owns the camera until it has handed it back. */
  const morphRef = useRef(false);
  /** Where the camera should be parked once the arriving layout is mounted. */
  const commitPose = useRef<Pose | null>(null);
  /** Where the album was left, so returning to it returns to the same place. */
  const albumPose = useRef<Pose>({ x: 0, y: 0, z: -150 });
  /** The journey in progress. Read by the morph camera below. */
  const flightRef = useRef<Flight | null>(null);

  const cameraX = useMotionValue(0);
  const cameraY = useMotionValue(0);
  const cameraZ = useMotionValue(-150);
  const morphT = useMotionValue(1);
  /** Paper drawn over the field. Only used when motion is asked to be reduced. */
  const veil = useMotionValue(0);

  /**
   * How far the field is pushed out of focus behind an open record.
   *
   * Driven by hand rather than by animating the `filter` string, because the
   * resting state has to be the literal keyword `none`. Any other value — even
   * `blur(0px) brightness(1)`, which is what this used to sit at — makes the
   * browser render the entire field into an offscreen surface and run a filter
   * pass over it on every single frame. At phone resolution that was three
   * million pixels read and written per frame to accomplish nothing, and it was
   * the largest cost in the whole drag.
   */
  const defocus = useMotionValue(0);
  const fieldFilter = useTransform(defocus, (v: number) =>
    v < 0.01 ? 'none' : `blur(${v * 40}px) brightness(${1 - v * 0.08})`);
  const gazeX = useMotionValue(0);
  const gazeY = useMotionValue(0);

  const LUXE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
  const LUXE_DURATION = 1.6;

  const cameraSpring = { stiffness: 45, damping: 40, mass: 1 };
  const gazeSpring = { stiffness: 30, damping: 30, mass: 1 };

  const smoothX = useSpring(cameraX, cameraSpring);
  const smoothY = useSpring(cameraY, cameraSpring);
  const smoothZ = useSpring(cameraZ, cameraSpring);

  const smoothGazeX = useSpring(gazeX, gazeSpring);
  const smoothGazeY = useSpring(gazeY, gazeSpring);

  /**
   * The camera the morph flies, derived from the one progress value that also
   * moves the cards. It withdraws to roughly 0.6x at the apex so both layouts
   * share a frame while the wall re-sorts, then pushes back in on the year it
   * settled on.
   */
  const flightPose = (axis: 'x' | 'y' | 'z') => (p: number) => {
    const f = flightRef.current;
    return f ? morphPose(f, p)[axis] : 0;
  };
  const morphCamX = useTransform(morphT, flightPose('x'));
  const morphCamY = useTransform(morphT, flightPose('y'));
  const morphCamZ = useTransform(morphT, flightPose('z'));

  /**
   * The camera everything around the photographs is drawn against — the dust,
   * the horizon, the year ruler.
   *
   * Normally it mirrors the springs you drag. For the length of a morph it
   * mirrors the flight instead, so the ruler seeks the year you are arriving at
   * while you are still arriving and the dust keeps its parallax. These are all
   * a frame behind the flight, which for background and chrome is invisible.
   * The photographs themselves cannot afford that, and derive the camera from
   * the flight directly — see the note in PhotoCard.
   */
  const viewX = useMotionValue(0);
  const viewY = useMotionValue(0);
  const viewZ = useMotionValue(-150);

  useEffect(() => {
    const sources = morphing ? [morphCamX, morphCamY, morphCamZ] : [smoothX, smoothY, smoothZ];
    const targets = [viewX, viewY, viewZ];
    // Both cameras agree at each handover — the flight starts at the spring's
    // value and ends at the pose the springs are jumped to — so this is a
    // change of source, never a change of position.
    targets.forEach((t, i) => t.jump(sources[i].get()));
    const unsubs = sources.map((s, i) => s.on('change', (v: number) => targets[i].set(v)));
    return () => unsubs.forEach((u) => u());
  }, [morphing, morphCamX, morphCamY, morphCamZ, smoothX, smoothY, smoothZ, viewX, viewY, viewZ]);

  // The field leans WITH the cursor, not against it.
  //
  // Frames sit at z ~= 150, and a small rotateY(t) shifts them by about z*t on
  // screen — so the previous mapping (cursor right -> -12deg) slid the whole
  // wall ~31px LEFT as the cursor went right, and ~21px UP as it went down.
  // Nothing was dragging it backwards; this was.
  //
  // The angle is capped by depth, so the lean always slides a frame by about
  // the same distance rather than by more and more as the camera pulls back.
  // Up close nothing changes — twelve degrees at z = 150 is well inside the
  // budget. Zoomed out it eases off, which is both what the composition wants
  // and what keeps a frame near where the culling maths expects it.
  const leanDeg = (cameraZ: number, max: number) => {
    const depth = Math.max(1, Math.abs(cameraZ));
    return Math.min(max, (Math.asin(Math.min(1, GAZE_SWING / depth)) * 180) / Math.PI);
  };
  const rotationY = useTransform([smoothGazeX, smoothZ],
    ([g, z]: any[]) => g * 2 * leanDeg(z, 12));
  const rotationX = useTransform([smoothGazeY, smoothZ],
    ([g, z]: any[]) => -g * 2 * leanDeg(z, 8));

  // Frames are drawn at (worldX - cameraX), so the background has to be driven
  // by -cameraX too. Without the negation the dust drifted against the
  // photographs on every drag.
  const particleScroll = useTransform(viewX, (v) => -v / CELL_W);

  const transitionConfig = { duration: LUXE_DURATION, ease: LUXE_EASE };

  // Input is swallowed while a record is open. Held in a ref so the window
  // listeners below can subscribe once, on mount, instead of tearing down and
  // re-attaching on every state change.
  const blockedRef = useRef(false);
  blockedRef.current = !!openMember || isLoading || morphing;

  /**
   * Wait for the archive, not for the clock.
   *
   * This was a bare 4,500ms timer. It was not waiting for images, or fonts, or
   * the first frame — it waited four and a half seconds and left, which meant a
   * fast connection sat looking at a title card long after the wall was ready,
   * and a slow one had the gate expire while the photographs were still
   * arriving. The one case where waiting would have helped was the case it did
   * not cover.
   *
   * Now it resolves on the three things that actually decide whether the wall
   * can be drawn — the album being read, the faces being ready, and the first
   * frames being decodable — with a floor so the title still registers, and the
   * old duration kept only as a ceiling for when something never resolves.
   *
   * Loading the content is part of this effect rather than one of its own
   * because the two are the same wait: there is nothing to decode until the
   * album has been read, so a separate effect would only have to be sequenced
   * back against this one.
   */
  useEffect(() => {
    let alive = true;
    let settled = false;
    const open = () => {
      if (settled) return;
      settled = true;
      setIsLoading(false);
    };

    const ceiling = setTimeout(open, 4500);
    const floor = new Promise<void>((r) => setTimeout(r, 900));

    const fonts = (document as any).fonts?.ready ?? Promise.resolve();

    // Neither loader rejects — a missing or unreadable file resolves to empty
    // content and reports itself to the console — so the gate cannot be held
    // shut by a failure. A broken album shows an empty wall, not a title card.
    const content = Promise.all([loadAlbum(), loadSite()]).then(([album, copy]) => {
      if (!alive) return [] as Memory[];
      setMembers(album.members);
      setAlbumFailed(album.failed);
      setSite(copy);
      return album.members;
    });

    // The handful nearest the opening camera position, not the whole archive:
    // waiting on every one would put the slowest in charge of the gate.
    const first = content.then((album) =>
      Promise.all(
        album.slice(0, 6).map((m) => {
          const img = new Image();
          img.src = plate(m.primaryImageUrl);
          return (img.decode?.() ?? Promise.resolve()).catch(() => {});
        })
      )
    );

    Promise.all([floor, fonts, first]).then(open);
    return () => {
      alive = false;
      clearTimeout(ceiling);
    };
  }, []);

  /**
   * Decode photographs up front and keep hold of them — on a desktop only.
   *
   * These are the 600px wall copies, about 1.4MB each once decoded. Asking a
   * phone to keep that resident while it is also carrying twenty-five composited
   * layers is how you get the renderer evicting textures and re-decoding them
   * mid-drag: the exact stutter this was meant to prevent, arrived at from the
   * other side.
   *
   * A phone does not need it. The virtualiser mounts a frame a full cell before
   * it can be seen, which is far more lead than a decode needs.
   *
   * Warming the wall copy is the whole point, and it used to warm the uploaded
   * file instead — which was defensible only while the archive was a fixed set of
   * 800px demo images. It is not what the wall paints, and once the CMS started
   * accepting 8MB uploads it was forty full-resolution photographs held decoded
   * to draw frames two inches across: on the order of 1.9GB of bitmap, on a
   * machine that gives no sign of it until the tab dies.
   *
   * The cap still matters. This used to warm the entire archive, which was fine
   * at a fixed thirty and would not have been at a hundred and fifty. Which
   * prints get warmed is arbitrary because the lattice scatters the array across
   * the wall anyway, so the first WARM_MAX are as good a subset as any.
   */
  const warmed = useRef<HTMLImageElement[]>([]);
  useEffect(() => {
    if (!members.length || COARSE) return;
    warmed.current = members.slice(0, WARM_MAX).map((m) => {
      const img = new Image();
      img.src = plate(m.primaryImageUrl);
      // A rejected decode just means we paint it the old way; nothing to do.
      img.decode?.().catch(() => {});
      return img;
    });
    return () => { warmed.current = []; };
  }, [members]);

  /**
   * Retire the opening hint.
   *
   * Keyed on `isDragging` rather than set from inside the drag handler, which
   * runs on every frame of every gesture and is not somewhere to be calling
   * setState from. Six seconds is the other way out, for a visitor who reads it,
   * understands it, and does nothing for a moment.
   */
  useEffect(() => {
    if (isLoading || hintSpent) return;
    if (isDragging) { setHintSpent(true); return; }
    const t = setTimeout(() => setHintSpent(true), 6000);
    return () => clearTimeout(t);
  }, [isLoading, isDragging, hintSpent]);

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    /**
     * The field leans toward the cursor. A phone has no cursor.
     *
     * Android synthesises mousemove from touches for compatibility, so every
     * tap and drag was tilting the whole wall by up to twelve degrees — an
     * effect nobody could have intended on a touchscreen, and one that moved
     * frames hundreds of pixels across the glass at wide zoom, because they sit
     * two thousand pixels deep and a rotation swings them through perspective.
     */
    const handleMouseMove = (e: MouseEvent) => {
      if (COARSE || blockedRef.current) return;
      gazeX.set(e.clientX / window.innerWidth - 0.5);
      gazeY.set(e.clientY / window.innerHeight - 0.5);
    };

    // One notch of the wheel is one move on the grid: down the years, or
    // sideways through a year's photographs. Wheel travel is accumulated and
    // then locked out briefly, so a trackpad flick is one step, not eight.
    const wheel = { acc: 0, until: 0 };

    const stepGrid = (dCol: number, dRow: number) => {
      const bands = navRef.current.bands;
      if (!bands.length) return;
      const here = nearestBand(bands, cameraY.get());
      const k = Math.max(0, Math.min(bands.length - 1, here + dRow));
      const lane = bands[k];
      const maxCol = Math.max(0, lane.members.length - 1);
      const atCol = Math.round((cameraX.get() - lane.originX) / CELL_W);
      const col = Math.max(0, Math.min(maxCol, atCol + dCol));
      animate(cameraY, lane.centreY, { duration: 0.7, ease: LUXE_EASE });
      animate(cameraX, lane.originX + col * CELL_W, { duration: 0.7, ease: LUXE_EASE });
    };

    const handleWheel = (e: WheelEvent) => {
      if (blockedRef.current) return;

      if (navRef.current.timeline) {
        if (e.ctrlKey) return; // leave browser zoom alone
        const now = performance.now();
        if (now < wheel.until) return;
        const sideways = e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY);
        wheel.acc += sideways && !e.shiftKey ? e.deltaX : e.deltaY;
        if (Math.abs(wheel.acc) < 40) return;
        const dir = Math.sign(wheel.acc);
        wheel.acc = 0;
        wheel.until = now + 320;
        stepGrid(sideways ? dir : 0, sideways ? 0 : dir);
        return;
      }

      // Album only. Frames sit at (-cameraZ) against a 2500px perspective;
      // keeping the near limit in front of that plane stops it inverting.
      const newZ = cameraZ.get() + e.deltaY * 0.8;
      cameraZ.set(Math.max(-1200, Math.min(2500, newZ)));
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('wheel', handleWheel, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('wheel', handleWheel);
    };
  }, [cameraZ, gazeX, gazeY]);

  /**
   * Pinch.
   *
   * There is no wheel on a phone, so without this the timeline had no zoom at
   * all — the mouse-only path steps the grid instead of zooming, by design.
   *
   * The gesture is anchored: whatever is under the midpoint of the two fingers
   * stays under it, both as they spread and as they travel together. That falls
   * out of one identity — a world point sits at (world − camera) × projection
   * on screen, so holding that product fixed while projection changes gives the
   * camera position it has to move to. Two-finger panning comes free with it.
   */
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    type Grip = { span: number; z: number; anchorX: number; anchorY: number };
    let grip: Grip | null = null;

    // Frames are drawn at depth −cameraZ against the 2500px perspective, so
    // this is the same factor PhotoCard projects with.
    const project = (z: number) => PERSPECTIVE / Math.max(400, PERSPECTIVE + z);

    const spanOf = (t: TouchList) =>
      Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

    // Measured from the centre of the screen, which is where the camera looks.
    const midOf = (t: TouchList) => ({
      x: (t[0].clientX + t[1].clientX) / 2 - window.innerWidth / 2,
      y: (t[0].clientY + t[1].clientY) / 2 - window.innerHeight / 2,
    });

    const onPointer = (e: PointerEvent) => {
      touchRef.current = e.pointerType === 'touch';
      movedRef.current = false;
    };

    const onStart = (e: TouchEvent) => {
      if (e.touches.length < 2 || blockedRef.current) return;
      pinchRef.current = true;
      cameraX.stop(); cameraY.stop(); cameraZ.stop();
      const z = cameraZ.get();
      const mid = midOf(e.touches);
      const scale = project(z);
      grip = {
        span: spanOf(e.touches),
        z,
        // The world point the fingers have hold of.
        anchorX: cameraX.get() + mid.x / scale,
        anchorY: cameraY.get() + mid.y / scale,
      };
    };

    const onMove = (e: TouchEvent) => {
      if (!grip || e.touches.length < 2) return;
      e.preventDefault();

      const ratio = spanOf(e.touches) / grip.span;
      // Invert projection for the depth that produces the requested scale, then
      // clamp — and re-read the scale from the clamped depth, so the anchor
      // stays honest at the ends of the range instead of sliding.
      const limit = navRef.current.timeline ? TIMELINE_ZOOM : ALBUM_ZOOM;
      const z = Math.max(limit[0], Math.min(limit[1],
        (PERSPECTIVE + grip.z) / ratio - PERSPECTIVE));
      const scale = project(z);
      const mid = midOf(e.touches);

      cameraZ.set(z);
      const nextX = grip.anchorX - mid.x / scale;
      const nextY = grip.anchorY - mid.y / scale;
      const b = boundsRef.current;
      cameraX.set(b ? Math.max(b.minX, Math.min(b.maxX, nextX)) : nextX);
      cameraY.set(b ? Math.max(b.minY, Math.min(b.maxY, nextY)) : nextY);
    };

    const onEnd = (e: TouchEvent) => {
      if (e.touches.length >= 2) return;
      grip = null;
      // Held down to the last finger. Releasing one of two would otherwise hand
      // the canvas to the pan handler mid-gesture and fling it by the distance
      // between the fingers.
      if (e.touches.length === 0 && pinchRef.current) {
        pinchRef.current = false;
        lastCameraZ.current = cameraZ.get();
      }
    };

    el.addEventListener('pointerdown', onPointer, { passive: true });
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      el.removeEventListener('pointerdown', onPointer);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [cameraX, cameraY, cameraZ]);

  /**
   * Virtualisation. The range check runs on every camera frame but allocates
   * nothing; React state only updates when the camera crosses a cell boundary,
   * so panning mounts a handful of frames rather than re-rendering the field.
   */
  useEffect(() => {
    if (isTimeline || !members.length) return;
    rangeRef.current = '';
    cellCache.current.clear();

    const sync = () => {
      const range = visibleRange(smoothX.get(), smoothY.get(), smoothZ.get(), viewport.w, viewport.h);
      const key = rangeKey(range);
      if (key === rangeRef.current) return;
      rangeRef.current = key;
      // Wandering far enough accumulates cells that will not be revisited soon.
      if (cellCache.current.size > 600) cellCache.current.clear();
      setCells(buildCells(range, members, cellCache.current, 'album', albumShift));
    };

    sync();
    const unsubs = [smoothX.on('change', sync), smoothY.on('change', sync), smoothZ.on('change', sync)];
    return () => unsubs.forEach((u) => u());
    // albumShift re-hangs the wall, so the cache of what hangs where is void.
  }, [members, isTimeline, albumShift, viewport.w, viewport.h, smoothX, smoothY, smoothZ]);

  const activeCells: (Cell | StageCard)[] = stage ?? (isTimeline ? timelineCells : cells);

  /** Ease the camera onto a lane's centreline, and back to the start of it. */
  const goToBand = useCallback((k: number) => {
    const band = bands[k];
    // A press that turned into a drag was someone moving the canvas across the
    // rail, not choosing a year.
    if (!band || morphRef.current || movedRef.current) return;
    animate(cameraY, band.centreY, { duration: 1.1, ease: LUXE_EASE });
    animate(cameraX, band.originX, { duration: 1.1, ease: LUXE_EASE });
  }, [bands, cameraX, cameraY]);

  /**
   * Change the order.
   *
   * The wall parts around the photograph you are looking at. That print is the
   * hinge: it holds its place on screen from beginning to end while the rest of
   * the album comes forward past the viewer and the years rise into place
   * behind it.
   *
   * The camera does not travel. Both layouts are pinned to the hinge first —
   * the timeline is laid down around it, or the album is re-hung under it — so
   * by the time anything moves there is nothing left to cross.
   */
  const requestOrder = useCallback((next: Ordering) => {
    if (next === order || morphRef.current || !members.length || !bands.length) return;

    // Pin the camera to what is on screen this instant, not to whatever a
    // half-settled spring was still travelling towards.
    cameraX.stop(); cameraY.stop(); cameraZ.stop();
    const src: Pose = { x: smoothX.get(), y: smoothY.get(), z: smoothZ.get() };
    cameraX.jump(src.x); cameraY.jump(src.y); cameraZ.jump(src.z);
    smoothX.jump(src.x); smoothY.jump(src.y); smoothZ.jump(src.z);

    const leaving = activeCells as Cell[];
    const hinge = hingeOf(leaving, src);
    if (!hinge) return;

    // Arriving prints approach from depth, so they start smaller than they end
    // and a place off the edge of the screen can still be on it at the start.
    const wide = (p: Pose, shift: number) => buildCells(
      visibleRange(p.x, p.y, p.z, viewport.w * MORPH_VIEW, viewport.h * MORPH_VIEW),
      members, undefined, 'album', shift,
    );

    // Reading depth on arrival; the album's own zoom is remembered and restored.
    const dst: Pose = { x: src.x, y: src.y, z: next === 'chronological' ? -150 : albumPose.current.z };
    let arriving: Cell[];
    let origin = bandOrigin;
    let shift = albumShift;

    if (next === 'chronological') {
      albumPose.current = src;
      // Lay the timeline down so the hinge's own year-slot is the place it is
      // already hanging. Every other year arranges itself around that.
      origin = alignBands(members, hinge);
      arriving = bandCells(buildBands(members, origin));
    } else {
      // Re-hang the album so the cell nearest the hinge carries it. A constant
      // rotation of the assignment; the lattice itself is untouched.
      shift = alignAlbum(members, hinge);
      arriving = wide(dst, shift);
    }

    // Both are pinned now rather than at the end. The stage is what is on
    // screen for the duration, so committing the layouts early costs nothing —
    // and it means the year ruler reads the arriving years from the first
    // frame instead of naming the wrong one until the transition lands.
    setBandOrigin(origin);
    setAlbumShift(shift);
    lastCameraZ.current = dst.z;

    const land = () => {
      // The camera is handed over by a layout effect, after the arriving layout
      // is in the DOM — doing it here would drag the cards still on screen.
      commitPose.current = dst;
      if (next === 'album') setCells(arriving);
      setOrder(next);
      setStage(null);
      setHeading(null);
    };

    setHeading(next);

    if (prefersReducedMotion()) {
      // The setting rules out the parting — but a cut is its own kind of jolt,
      // so the two compositions pass through paper instead of colliding.
      morphRef.current = true;
      animate(veil, 1, {
        duration: 0.3,
        ease: 'easeOut',
        onComplete: () => {
          land();
          animate(veil, 0, { duration: 0.45, ease: 'easeOut' });
        },
      });
      return;
    }

    morphRef.current = true;
    flightRef.current = { src, dst };
    morphT.jump(0);
    setStage(planParting(leaving, arriving, hinge.member, src));
    // Linear: the camera and every card apply their own easing to this, after
    // their own delay. One clock, so nothing can come apart.
    animate(morphT, 1, { duration: MORPH_DURATION, ease: 'linear', onComplete: land });
  }, [order, members, bands, bandOrigin, albumShift, activeCells, viewport.w, viewport.h,
      cameraX, cameraY, cameraZ, smoothX, smoothY, smoothZ, morphT, veil]);

  // Hands the camera to the layout that has just mounted. useLayoutEffect, so
  // the jump and the swap are the same frame and neither is ever painted alone.
  useLayoutEffect(() => {
    const pose = commitPose.current;
    if (!pose) return;
    commitPose.current = null;
    cameraX.jump(pose.x); cameraY.jump(pose.y); cameraZ.jump(pose.z);
    smoothX.jump(pose.x); smoothY.jump(pose.y); smoothZ.jump(pose.z);
    morphT.jump(1);
    morphRef.current = false;
  }, [order, stage, cameraX, cameraY, cameraZ, smoothX, smoothY, smoothZ, morphT]);

  useEffect(() => {
    animate(defocus, openMember ? 1 : 0, transitionConfig);
    if (openMember) {
      lastCameraZ.current = cameraZ.get();
      animate(cameraZ, -500, transitionConfig);
      animate(gazeX, 0, { duration: 1, ease: LUXE_EASE });
      animate(gazeY, 0, { duration: 1, ease: LUXE_EASE });
    } else if (!isLoading) {
      animate(cameraZ, lastCameraZ.current, transitionConfig);
    }
  }, [openMember, isLoading, cameraZ, gazeX, gazeY]);

  /**
   * Take the camera off whatever it was doing.
   *
   * A settle or a glide is a running animation on cameraX/cameraY, and a
   * running animation overwrites the value every frame — `set` does not cancel
   * it. Without this, putting a finger down within a second of the last release
   * meant dragging against the tail of the previous animation, which is exactly
   * what "hard to scroll" felt like.
   */
  const handlePanStart = useCallback(() => {
    if (blockedRef.current) return;
    panRef.current = true;
    cameraX.stop();
    cameraY.stop();
  }, [cameraX, cameraY]);

  const handleDrag = useCallback((_: any, info: PanInfo) => {
    if (blockedRef.current || pinchRef.current) return;
    if (!panRef.current) handlePanStart();

    // A little slack before a press counts as a drag, so a slightly imprecise
    // tap still opens a record instead of nudging the canvas.
    if (Math.abs(info.offset.x) > 14 || Math.abs(info.offset.y) > 14) {
      movedRef.current = true;
      setIsDragging(true);
    }

    // Direct manipulation: the canvas tracks the pointer 1:1 ON SCREEN, which
    // means dividing by the projection — a pointer crossing 100 screen pixels
    // covers more world the further out the camera is. Without this the canvas
    // lagged the finger by exactly the zoom factor, at half speed fully out.
    const scale = PERSPECTIVE / Math.max(400, PERSPECTIVE + smoothZ.get());
    const nextX = cameraX.get() - info.delta.x / scale;
    const nextY = cameraY.get() - info.delta.y / scale;
    if (bounds) {
      cameraX.set(Math.max(bounds.minX, Math.min(bounds.maxX, nextX)));
      cameraY.set(Math.max(bounds.minY, Math.min(bounds.maxY, nextY)));
    } else {
      cameraX.set(nextX);
      cameraY.set(nextY);
    }
  }, [cameraX, cameraY, smoothZ, bounds, handlePanStart]);

  /**
   * Let go and keep going.
   *
   * A finger expects the canvas to carry, overshoot a little at the ends, and
   * come to rest wherever it runs out — not to be pulled onto a grid line. The
   * grid is still there for the mouse, where a wheel notch is a discrete step
   * and there is no throw to honour.
   */
  const glide = useCallback((v: MotionValue<number>, velocity: number, min: number, max: number) => {
    animate(v, v.get(), {
      type: 'inertia',
      velocity,
      // Tuned against the real generator for an eighteen-year archive: a gentle
      // swipe moves about a year, a firm one two, and a hard flick four or
      // five — so three throws cross the whole thing. Everything settles inside
      // 2.3s. The defaults were a third of this and felt like wading.
      power: 0.8,
      timeConstant: 260,
      min,
      max,
      // Overdamped (critical is ~32 at this stiffness), so the ends absorb an
      // overshoot instead of bouncing it back.
      bounceStiffness: 260,
      bounceDamping: 38,
      restDelta: 0.5,
    });
  }, []);

  /**
   * Come to rest on the grid.
   *
   * The composition is locked to intersections, so a release lands on one: a
   * year's centreline and a photograph's column. Slowly, that is the nearest
   * intersection. Thrown, it is the next one along — a flick should carry you
   * somewhere rather than springing back to where you started, which is what
   * every list on a phone does and what this did not.
   */
  const settle = useCallback((vx = 0, vy = 0) => {
    if (!isTimeline || !bands.length || morphRef.current) return;
    const originX = bands[0].originX;
    const originY = bands[0].centreY;

    const land = (raw: number, v: number, max: number) => {
      // Dragging left moves the camera right, so a leftward throw (negative
      // velocity) advances.
      const next = Math.abs(v) > FLICK ? (v < 0 ? Math.ceil(raw) : Math.floor(raw)) : Math.round(raw);
      return Math.max(0, Math.min(max, next));
    };

    const row = land((cameraY.get() - originY) / YEAR_PITCH, vy, bands.length - 1);
    const lane = bands[row];
    const col = land((cameraX.get() - lane.originX) / CELL_W, vx, Math.max(0, lane.members.length - 1));

    animate(cameraY, lane.centreY, { duration: 0.85, ease: LUXE_EASE });
    animate(cameraX, originX + col * CELL_W, { duration: 0.85, ease: LUXE_EASE });
  }, [isTimeline, bands, cameraX, cameraY]);

  settleRef.current = settle;

  const handlePanEnd = useCallback((_: any, info: PanInfo) => {
    panRef.current = false;
    setIsDragging(false);
    if (pinchRef.current) return; // the pinch handler owns the release
    // Pan now starts at the root, which spans the open record too. A drag over
    // the record must not throw the canvas behind it.
    if (blockedRef.current) return;

    const vx = info?.velocity.x ?? 0;
    const vy = info?.velocity.y ?? 0;

    // A mouse gets the grid it was asked for. A finger gets a canvas.
    if (!touchRef.current || !isTimeline || !bands.length) {
      settle(vx, vy);
      return;
    }
    if (morphRef.current || !bounds) return;

    // Velocity arrives in screen pixels; the camera lives in world units, and
    // travels opposite the finger.
    const scale = PERSPECTIVE / Math.max(400, PERSPECTIVE + smoothZ.get());
    // Sideways travel is held to the year you come to rest in, so a throw
    // cannot leave you parked in the empty paper beside a one-photograph year.
    const lane = bands[nearestBand(bands, cameraY.get())];
    glide(cameraX, -vx / scale, lane.originX,
      lane.originX + Math.max(0, lane.members.length - 1) * CELL_W);
    glide(cameraY, -vy / scale, bounds.minY, bounds.maxY);
  }, [settle, glide, isTimeline, bands, bounds, cameraX, cameraY, smoothZ]);

  /**
   * Stable across renders so React.memo keeps holding on the mounted frames.
   *
   * Asks movedRef, not draggingRef. Both a tap and the end of a pan fire on
   * pointerup, and draggingRef is cleared by whichever of them runs first — so
   * a drag that happened to finish over a photograph could open it. movedRef is
   * not cleared until the next press, which is the only way to answer "did this
   * gesture travel?" after the gesture is over.
   */
  const handleExplore = useCallback((cell: Cell) => {
    if (movedRef.current) return;
    // A frame wins over whatever a link had open, so the record that opens is
    // always the photograph that was actually touched.
    setLinked(null);
    setActiveCell(cell);
  }, []);

  /**
   * Open a record with no frame behind it — from a shared link, or from the
   * list. The wall stays where it is; there is nothing to fly from.
   */
  const openRecord = useCallback((member: Memory) => {
    setActiveCell(null);
    setLinked(member);
  }, []);

  /* -------------------------------------------------------------------------
     One photograph, one address.

     Until this the album had no URLs at all — one page, and every visitor
     landed on the same arbitrary patch of an infinite wall. For a family
     archive that is the wrong shape: the thing people want to do with a
     photograph is send it to somebody, and the only answer available was
     "open the album and wander until you find it".

     The plate number is the address because it is already the album's own
     public numbering — printed on the frame, printed in the record, and derived
     from the order the owner dragged into place. A hash rather than a path so
     that no server rewrite is involved and the album stays a single static file
     that can be hosted anywhere.

     It also buys the Android back button, which is worth as much on a phone as
     the sharing is everywhere else: opening a record pushes an entry, so back
     closes the record instead of leaving the album entirely.

     Note that adding or removing a photograph re-numbers everything after it,
     so an old link can land on a different photograph. That is the same
     property the wall has — the album is a list, and its positions are its
     names — and the alternative is storing an id per record that an owner would
     have to see and could not be allowed to edit.
     ------------------------------------------------------------------------- */
  const plateInHash = () => {
    const m = window.location.hash.match(/^#\/plate\/(\d{1,3})$/);
    return m ? m[1].padStart(3, '0') : null;
  };

  /** What is open, for the listener below, which must not re-subscribe. */
  const openRef = useRef<string | null>(null);
  openRef.current = openMember?.index ?? null;

  // Read the address: on arrival, and whenever the visitor navigates within it.
  useEffect(() => {
    if (!members.length) return;

    const sync = () => {
      const plate = plateInHash();
      // Already showing what the address asks for. This is the case that would
      // otherwise close and reopen the record on every push.
      if (plate === openRef.current) return;
      if (!plate) {
        setActiveCell(null);
        setLinked(null);
        return;
      }
      const found = members.find((m) => m.index === plate);
      if (found) {
        setActiveCell(null);
        setLinked(found);
      }
      // A plate that is not in the album is left alone rather than corrected:
      // an old link should land on the wall, not on an error.
    };

    sync();
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, [members]);

  // Write the address. pushState fires neither popstate nor hashchange, so this
  // and the listener above cannot drive each other.
  useEffect(() => {
    if (!members.length) return;
    const want = openMember ? `#/plate/${openMember.index}` : '';
    const have = window.location.hash;
    if (want) {
      // Opening pushes, so back closes the record rather than leaving the album.
      if (have !== want) window.history.pushState(null, '', want);
    } else if (have.startsWith('#/plate/')) {
      // Closing replaces. Pushing here too would stack an entry per open, and
      // back off a closed record would re-open the photograph just dismissed —
      // which is precisely the gesture people use to mean "no, out".
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, [openMember, members.length]);

  // The horizon rests on the middle row of whichever band the camera is nearest,
  // and fades away while you are travelling through the gap between bands.
  const horizonY = useTransform([viewY, viewZ], ([y, z]: any[]) => {
    const projection = PERSPECTIVE / Math.max(400, PERSPECTIVE + z);
    return (Math.round(y / BAND_PITCH) * BAND_PITCH - y) * projection;
  });

  // No gap-based fade: the field is continuous now, so keying opacity on
  // distance-from-band would flicker the horizon on and off as you pan.
  const horizonOpacity = useTransform(viewZ, [-500, -150], [0, 0.05]);

  return (
    <SiteProvider value={site}>
    <motion.div
      ref={rootRef}
      // The canvas is dragged from here, not from the field.
      //
      // The year rail is a sibling of the field, so while the field owned the
      // pan, a drag that began anywhere over the rail never reached it — 35% of
      // a phone screen, centred on the spot a thumb naturally starts from. Pan
      // at the root and no overlay can carve a dead zone out of the canvas
      // again; what still wants to be tappable says so for itself.
      onPanStart={handlePanStart}
      onPan={handleDrag}
      onPanEnd={handlePanEnd}
      className={`relative h-screen w-full bg-[#F9F6F1] overflow-hidden select-none transition-colors duration-1000 ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      // touch-action: none hands every gesture to us — without it the browser
      // claims the pinch for its own page zoom and swipes scroll the document.
      style={{ touchAction: 'none' }}
    >
      {/* First in the tab order, so it is the first thing a keyboard reaches
          and the last thing a pointer ever sees. */}
      <RecordIndex members={members} onOpen={openRecord} undatedLabel={site.undatedLabel} />

      {/* An album that could not be read looks exactly like one that is empty,
          and both look exactly like a site that is broken. Say which. */}
      {!isLoading && !members.length && <EmptyAlbum failed={albumFailed} />}

      <AnimatePresence>
        {isLoading && (
          <motion.div
            key="loader"
            // 2.5s of fade on top of the wait was most of the delay people felt.
            exit={{ opacity: 0, scale: 1.06, filter: 'blur(24px)', transition: { duration: 1.1, ease: LUXE_EASE } }}
            className="fixed inset-0 z-[500] flex flex-col items-center justify-center bg-[#F9F6F1]"
          >
             {/* Forty motes on an infinite repeat, and below them a title dealt
                 out one letter at a time on a rotateX. The opening screen is
                 pure decoration, which makes it the easiest thing here to hand
                 back to somebody who has asked for less of it: reduced motion
                 gets the same words, arriving at once. */}
             {!REDUCED_MOTION && (
             <div className="absolute inset-0 overflow-hidden pointer-events-none">
                {[...Array(40)].map((_, i) => (
                  <motion.div
                    key={i}
                    initial={{ scale: 0, opacity: 0, x: (Math.random() - 0.5) * window.innerWidth, y: (Math.random() - 0.5) * window.innerHeight }}
                    animate={{ scale: [0, Math.random() * 2 + 1, 0], opacity: [0, 0.4, 0], x: (Math.random() - 0.5) * window.innerWidth * 1.5, y: (Math.random() - 0.5) * window.innerHeight * 1.5 }}
                    transition={{ duration: 8 + Math.random() * 5, repeat: Infinity, delay: i * 0.1, ease: "easeInOut" }}
                    className="absolute top-1/2 left-1/2 w-1 h-1 bg-neutral-900/10 rounded-full blur-[1px]"
                  />
                ))}
             </div>
             )}
             <motion.div className="relative z-20 text-center flex flex-col items-center">
                <div className="flex overflow-hidden mb-8 px-4">
                  {REDUCED_MOTION ? (
                    <span className="font-serif italic text-4xl sm:text-8xl text-neutral-900 tracking-[-0.05em]">{site.shortName}</span>
                  ) : site.shortName.split("").map((char, i) => (
                    <motion.span key={i} initial={{ y: 100, opacity: 0, rotateX: -90 }} animate={{ y: 0, opacity: 1, rotateX: 0 }} transition={{ delay: 0.5 + i * 0.08, duration: 1.8, ease: LUXE_EASE }} className="font-serif italic text-4xl sm:text-8xl text-neutral-900 tracking-[-0.05em] inline-block origin-bottom">{char === " " ? " " : char}</motion.span>
                  ))}
                </div>
                <motion.div initial={{ width: REDUCED_MOTION ? 64 : 0, opacity: 1 }} animate={{ width: 64, opacity: 1 }} transition={REDUCED_MOTION ? { duration: 0 } : { delay: 1.5, duration: 1.2 }} className="h-[1px] bg-neutral-300" />
                <motion.p initial={{ opacity: REDUCED_MOTION ? 1 : 0, y: REDUCED_MOTION ? 0 : 10 }} animate={{ opacity: 1, y: 0 }} transition={REDUCED_MOTION ? { duration: 0 } : { delay: 2.2, duration: 1.5 }} className="mt-8 font-sans text-[8px] sm:text-[9px] uppercase tracking-[0.5em] sm:tracking-[0.8em] text-neutral-400 font-light text-center px-6">{splashLine}</motion.p>
             </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="fixed inset-0 pointer-events-none flex items-center justify-center z-[5] overflow-hidden">
        {!isTimeline && !morphing && (
          <motion.div style={{ opacity: horizonOpacity, y: horizonY }} className="absolute w-[300vw] h-[1px] bg-neutral-900 left-[-100vw] top-1/2" />
        )}
      </div>

      <motion.div
        className="relative w-full h-full"
        animate={{ opacity: isLoading ? 0 : 1 }}
        transition={transitionConfig}
        style={{
          filter: fieldFilter,
          pointerEvents: (openMember || isLoading || morphing) ? 'none' : 'auto',
        }}
      >
        <BackgroundParticles scrollX={particleScroll} isDragging={isDragging} />
        <main className="relative z-10 w-full h-full flex items-center justify-center perspective-container">
          <motion.div style={{ rotateY: rotationY, rotateX: rotationX }} className="relative w-full h-full flex items-center justify-center pointer-events-none preserve-3d">
            {activeCells.map((cell) => (
               <PhotoCard
                 key={cell.key}
                 cell={cell}
                 isSelected={activeCell?.key === cell.key}
                 isAnySelected={!!openMember}
                 /* On a phone this must not change while dragging.
                    Inside the card it only feeds the hover affordances — which
                    COARSE has already switched off — and a guard against a drag
                    ending on a photograph, which movedRef now answers properly.
                    So flipping it re-rendered all twenty-five cards twice per
                    drag for no visible difference, and that is the ~60ms block
                    that shows up once in every recorded drag, in both views. */
                 isDragging={COARSE ? morphing : (isDragging || morphing)}
                 viewW={viewport.w}
                 viewH={viewport.h}
                 cameraX={viewX} cameraY={viewY} cameraZ={viewZ}
                 morph={morphT}
                 flight={morphing ? flightRef.current : null}
                 onExplore={handleExplore}
               />
            ))}
          </motion.div>
        </main>
      </motion.div>

      {/*
        The one instruction the album gives.

        An infinite wall with no chrome on it does not announce that it can be
        dragged — it reads as a picture of an album rather than an album — and a
        visitor who does not think to try is left with whatever happened to be
        under the opening camera. This says the one thing, once, and then leaves.

        Editable, and allowed to be empty. It is a line of copy, and the owner is
        the person who knows what their own family will need told.
      */}
      <AnimatePresence>
        {!isLoading && !openMember && !hintSpent && !!site.hint && (
          <motion.p
            key="hint"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: REDUCED_MOTION ? 0 : 1.2, ease: LUXE_EASE }}
            // Not announced: it is an affordance for a pointer, and anyone
            // without one has the list, which says considerably more.
            aria-hidden="true"
            className="fixed z-[115] bottom-8 left-1/2 -translate-x-1/2 pointer-events-none
                       font-sans text-[9px] uppercase tracking-[0.5em] text-neutral-400 font-light whitespace-nowrap"
          >
            {site.hint}
          </motion.p>
        )}
      </AnimatePresence>

      {/* Above the field and the ruler, below the control that summoned it. */}
      <motion.div
        style={{ opacity: veil }}
        className="fixed inset-0 z-[110] bg-[#F9F6F1] pointer-events-none"
      />

      {/* Deliberately outside the field wrapper. That wrapper animates `filter`,
          and any filter other than `none` creates a stacking context — so a
          z-index set inside it cannot compete with a sibling that carries a
          positive one, however large the number. */}
      <Navigation order={heading ?? order} onSetOrder={requestOrder} busy={morphing} dateline={dateline} />

      {/* Keyed on where the wall is heading, not where it is: the ruler draws
          itself in as the camera flies toward the years, and leaves the moment
          you ask for the album back. Reading the flight camera, it seeks the
          year you are arriving at while you are still arriving. */}
      <AnimatePresence>
        {(heading ?? order) === 'chronological' && !openMember && !isLoading && (
          <TimelineSpine bands={bands} cameraY={viewY} onJump={goToBand} />
        )}
      </AnimatePresence>

      <DetailDrawer member={openMember} onClose={closeRecord} />
    </motion.div>
    </SiteProvider>
  );
}

export default App;
