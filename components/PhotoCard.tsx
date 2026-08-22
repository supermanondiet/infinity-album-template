import React from 'react';
import { motion, useTransform, MotionValue, useMotionValue, useSpring, animate } from 'framer-motion';
import { Cell, StageCard, Flight, PERSPECTIVE, CELL_W, CARD_W, CARD_H, MORPH_SPAN, GAZE_SWING, easeCard, morphPose } from '../infiniteField';
import { COARSE, plate } from '../device';
import { useSite } from '../SiteContext';

interface PhotoCardProps {
  cell: Cell | StageCard;
  isSelected: boolean;
  isAnySelected: boolean;
  isDragging: boolean;
  viewW: number;
  viewH: number;
  cameraX: MotionValue<number>;
  cameraY: MotionValue<number>;
  cameraZ: MotionValue<number>;
  /** 0 → 1 while the album is re-sorting. Parked at 1 the rest of the time. */
  morph: MotionValue<number>;
  /** The camera's journey, while there is one. See the note in the transform. */
  flight: Flight | null;
  onExplore: (cell: Cell) => void;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

const LUXE_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const PhotoCard: React.FC<PhotoCardProps> = React.memo(({
  cell,
  isSelected,
  isAnySelected,
  isDragging,
  viewW,
  viewH,
  cameraX,
  cameraY,
  cameraZ,
  morph,
  flight,
  onExplore,
}) => {
  const site = useSite();
  const { member } = cell;

  // A card in flight carries its own destination. Everything else on the wall
  // is stationary and reads its position straight off the cell.
  const moving = 'toX' in cell ? (cell as StageCard) : null;

  // Keyed on the URL rather than a bare boolean, so the state clears itself if
  // the record's image is later changed in the editor.
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);

  /*
    Wall copy first, uploaded file second, "Plate Missing" last.

    `plate()` rewrites to a derivative the build wrote, and the build no longer
    stops for a photograph it cannot read — it skips it and says so. That is the
    right trade for an album that has to stay editable, but it means a derivative
    can legitimately be absent, and before this the frame went straight to the
    missing state without trying the file that is definitely there.

    One retry, not a chain: if the uploaded file will not load either, there is
    nothing else to ask for.
  */
  const wall = plate(member.primaryImageUrl);
  const uploaded = member.primaryImageUrl;
  const src = failedSrc === wall && uploaded !== wall ? uploaded : wall;
  const imageFailed = failedSrc === src;

  const localTiltX = useMotionValue(0);
  const localTiltY = useMotionValue(0);
  const smoothLocalTiltX = useSpring(localTiltX, { stiffness: 150, damping: 25 });
  const smoothLocalTiltY = useSpring(localTiltY, { stiffness: 150, damping: 25 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isAnySelected || isDragging) return;
    const rect = e.currentTarget.getBoundingClientRect();
    localTiltX.set(((e.clientY - rect.top) / rect.height - 0.5) * -15);
    localTiltY.set(((e.clientX - rect.left) / rect.width - 0.5) * 15);
  };

  const handleMouseLeave = () => {
    localTiltX.set(0);
    localTiltY.set(0);
  };

  const focusFade = useMotionValue(1);

  React.useEffect(() => {
    animate(focusFade, isAnySelected ? (isSelected ? 1 : 0) : 1, { duration: 1.6, ease: LUXE_EASE });
  }, [isAnySelected, isSelected]);

  // Half the screen diagonal: the radius at which a frame has left the viewport
  // and must have finished fading, so the culling boundary is never visible.
  const edge = Math.hypot(viewW, viewH) * 0.5;

  const t = useTransform(
    [cameraX, cameraY, cameraZ, focusFade, morph],
    ([camX, camY, camZ, fFade, p]: any[]) => {
      let worldX = cell.worldX;
      let worldY = cell.worldY;
      let rotate = cell.rotate;
      let zShift = cell.zShift;
      let flightFade = 1;
      let cX = camX, cY = camY, cZ = camZ;

      if (moving && flight) {
        // One progress value drives the whole field — the camera included. The
        // camera is recomputed here rather than read from a motion value on
        // purpose: chained motion values resolve a frame apart, and a camera
        // one frame behind the cards it is framing shears the composition by
        // over a hundred pixels at the speeds this move reaches. Deriving both
        // from the same p makes that impossible.
        //
        // Each card reads p through its own delay, so the wall sets off in a
        // wave rather than in lockstep, and all of it has landed by p = 0.92 —
        // just before the camera finishes arriving.
        const local = easeCard(clamp01((p - moving.delay) / MORPH_SPAN));
        const airborne = Math.sin(Math.PI * local);

        worldX = moving.worldX + (moving.toX - moving.worldX) * local;
        worldY = moving.worldY + (moving.toY - moving.worldY) * local;
        rotate = moving.rotate + (moving.toRotate - moving.rotate) * local + moving.sway * airborne;
        zShift = moving.zShift + (moving.toZShift - moving.zShift) * local + moving.lift * airborne;

        // A departing print holds its ink until it is well clear of the wall,
        // and an arriving one takes it on early — so the two are on screen
        // together through the middle rather than handing over through a gap.
        // Depth keeps them legible: what is leaving is large and close, what is
        // arriving is small and far, and they never read as one crowd.
        flightFade =
          moving.fade === 'out' ? 1 - clamp01((local - 0.30) / 0.55)
          : moving.fade === 'in' ? clamp01(local / 0.45)
          : 1;

        const pose = morphPose(flight, p);
        cX = pose.x; cY = pose.y; cZ = pose.z;
      }

      const dx = worldX - cX;
      const dy = worldY - cY;
      const z = -cZ + zShift;

      // CSS perspective projects a frame's position and its size by the same
      // factor, so the gaps between frames scale with the frames themselves and
      // they can never collide — however far the camera dollies in.
      const projection = PERSPECTIVE / Math.max(400, PERSPECTIVE - z);
      const screenDist = Math.hypot(dx, dy) * projection;

      const edgeFade = clamp01((edge + 340 - screenDist) / 340);
      const nearFade = clamp01((1300 - z) / 400);
      const opacity = edgeFade * nearFade * fFade * flightFade;

      const centre = clamp01(1 - screenDist / (CELL_W * 1.2));

      /**
       * Is this frame anywhere near the glass?
       *
       * The fade is radial, but a screen is a rectangle, and the two disagree
       * badly in portrait: at phone size the field mounts twenty-five frames
       * and exactly three of them touch the viewport. The other twenty-two are
       * off the sides, fully opaque, each carrying a composited layer.
       *
       * The mounted range cannot simply be tightened — it has to cover the fade
       * radius and the camera's drift or frames pop in. So they stay mounted,
       * keeping their decoded image and their place in the lattice, and are
       * taken out of the paint instead. A whole card of margin means each one
       * is rasterised well before it can be seen.
       */
      // 0.8 of a card of margin, which has to sit inside two bounds. Above ~1.0
      // a frame is still being painted at the moment the recycler hands its
      // slot to a different photograph, and you would see the swap. Below ~0.5
      // the margin is thinner than the card's own half-width and it could be
      // culled while a sliver is on screen. This leaves ~100px of lead before a
      // frame can be seen and ~50px of clearance before its slot turns over.
      const sx = Math.abs(dx) * projection;
      const sy = Math.abs(dy) * projection;

      /**
       * The whole field is tilted toward the cursor, and this is a flat model
       * of it.
       *
       * A rotation of the parent swings a frame across the glass by roughly its
       * depth times the sine of the angle — and these sit thousands of pixels
       * deep once you zoom out, so a twelve degree lean moves them further than
       * the screen is wide. The cull was measuring one geometry while the
       * browser drew another, and hid frames sitting in plain sight.
       *
       * Rather than invert the parent's matrix here, the margin absorbs the
       * largest displacement the lean can produce. It costs nothing where it
       * does not apply: on a phone the lean is disabled outright, so z is small
       * and the term with it.
       */
      const lean = COARSE ? 0 : GAZE_SWING * projection;
      const nearX = CARD_W * 0.8 * projection + lean;
      const nearY = CARD_H * 0.8 * projection + lean;
      const near = sx - nearX < viewW / 2 && sy - nearY < viewH / 2;

      return {
        x: dx,
        y: dy,
        z,
        visibility: (near && opacity > 0.004 ? 'visible' : 'hidden') as 'visible' | 'hidden',
        rotateX: (dy / 4000) * -3,
        rotateY: Math.max(-15, Math.min(15, -(dx / CELL_W) * 2.5)),
        rotateZ: rotate,
        opacity,
        scale: 1 + centre * 0.05,
        pointerEvents: opacity > 0.35 ? ('auto' as const) : ('none' as const),
        // Keyed on true depth so stacking always agrees with what perspective
        // puts in front. zShift gives neighbours a real gap to sort on.
        zIndex: Math.round(10000 + z * 4),
        // Captions track the photograph exactly: if you can see the frame, you
        // can read its caption. They used to start fading at 0.72 of the screen
        // radius, which left whole rows of visible photographs unlabelled.
        textOpacity: edgeFade,
      };
    },
  );

  const transform = useTransform(t, (v) =>
    `translate3d(${v.x}px, ${v.y}px, ${v.z}px) scale(${v.scale}) ` +
    `rotateX(${v.rotateX}deg) rotateY(${v.rotateY}deg) rotateZ(${v.rotateZ}deg)`);

  /**
   * Two different questions, which used to share one answer.
   *
   * `canHover` is about the cursor: the lift, the shadow, the colour warming
   * under a pointer. A finger has none of that, so on touch it is off — which
   * is correct, and which silently took the tap with it, because opening a
   * record was gated on the same flag. On a phone that meant no photograph
   * could be opened at all.
   */
  const canHover = !COARSE && !isAnySelected && !isDragging;
  const canOpen = !isAnySelected && !isDragging;

  return (
    <motion.div
      style={{
        position: 'absolute',
        // One string rather than seven separate motion values.
        //
        // Framer assembles the transform from x/y/z/rotate/scale, and each of
        // those is its own MotionValue with its own subscription and its own
        // job in the frame loop. Composed here instead, a card costs four
        // updates a frame rather than ten — across a field of twenty-five that
        // is 150 fewer pieces of per-frame bookkeeping. Scale is uniform, so
        // its order against the rotations does not matter.
        transform,
        opacity: useTransform(t, (v) => v.opacity),
        visibility: useTransform(t, (v) => v.visibility) as any,
        pointerEvents: useTransform(t, (v) => v.pointerEvents) as any,
        zIndex: useTransform(t, (v) => v.zIndex),
        transformStyle: 'preserve-3d',
        willChange: 'transform, opacity',
      }}
      className="w-56 sm:w-64 aspect-[3/4] flex flex-col items-center justify-start origin-center select-none"
    >
      <motion.div
        className={`relative w-full h-full transition-shadow duration-700 ${canHover ? 'group cursor-pointer' : canOpen ? 'cursor-pointer' : 'cursor-default'}`}
        onMouseMove={COARSE ? undefined : handleMouseMove}
        onMouseLeave={COARSE ? undefined : handleMouseLeave}
        onTap={() => {
          // onTap is more robust for touch devices than onClick
          if (canOpen) onExplore(cell);
        }}
        whileHover={canHover ? {
          scale: 1.08,
          y: -25,
          z: 60,
          transition: { duration: 0.6, ease: LUXE_EASE },
        } : {}}
        // A press should acknowledge itself whatever is doing the pressing —
        // more so on a phone, where there is no hover state to have told you
        // the frame was live in the first place.
        whileTap={canOpen ? { scale: 0.95, z: -20 } : {}}
      >
        <motion.div
          // The cursor tilt is two springs feeding two more transform values per
          // card. A finger has no cursor to follow, so on touch the whole thing
          // is left off the element rather than bound and never moved.
          style={COARSE
            ? { transformStyle: 'preserve-3d' }
            : { rotateX: smoothLocalTiltX, rotateY: smoothLocalTiltY, transformStyle: 'preserve-3d' }}
          // transition-all asks the browser to watch every animatable property
          // on every one of these. Nothing here transitions without a hover.
          className={`relative w-full aspect-[4/5] bg-white p-2 border border-neutral-100/50 shadow-sm ${canHover ? 'transition-all duration-700 ease-[0.16,1,0.3,1] group-hover:shadow-[0_35px_60px_-15px_rgba(0,0,0,0.2)] group-hover:border-neutral-300' : ''}`}
        >
          <div className={`absolute top-1 right-1.5 z-40 transition-opacity ${canHover ? 'opacity-40 group-hover:opacity-100' : 'opacity-40'}`}>
            <span className="font-sans text-[5px] uppercase tracking-[0.2em] text-neutral-400 group-hover:text-neutral-600">
              {site.card.idLabel} {member.index}
            </span>
          </div>

          <div className="absolute inset-2 overflow-hidden bg-neutral-200/50 archival-mask flex items-center justify-center pointer-events-none">
            {/* mix-blend-mode makes the compositor read back what is behind the
                element, which it cannot do on the fast path — twenty-five of
                them is twenty-five readbacks a frame. The full-screen grain
                already lays paper over everything, so on a phone this second
                layer per photograph buys almost nothing for what it costs. */}
            {!COARSE && (
              <div className="absolute inset-0 bg-[url('/textures/natural-paper.png')] opacity-20 pointer-events-none mix-blend-multiply" />
            )}

            {imageFailed ? (
              // A frame whose print cannot be fetched stays a frame. Hiding the
              // <img> left a blank white mount that read as a rendering fault —
              // the plate is missing, and the wall should say so.
              <div className="relative z-10 flex flex-col items-center justify-center gap-2 px-3 text-center">
                <span className="font-serif italic text-2xl text-neutral-400 leading-none">{member.index}</span>
                <span className="w-5 h-[1px] bg-neutral-300" />
                <span className="font-sans text-[8px] uppercase tracking-[0.25em] text-neutral-500">{site.card.missingLabel}</span>
              </div>
            ) : (
              <motion.img
                // Keyed so a recycled frame gets a fresh element rather than a
                // mutated src. Mutating would leave the previous photograph on
                // screen until the new one decoded; this way the worst case is
                // an empty mount, and it happens while the frame is hidden.
                // One node rebuilt instead of the card's nine.
                key={src}
                src={src}
                alt={member.alt}
                draggable="false"
                // No loading="lazy": these frames are absolutely positioned in a
                // preserve-3d context and move by transform, never by scrolling,
                // so the browser's intersection heuristic cannot be relied on to
                // ever fetch them. Virtualisation is already the lazy loading —
                // only the ~49 frames near the camera are ever mounted.
                // A synchronous decode blocks the thread that is dragging the
                // canvas, and on a phone decoding one of these is long enough
                // to drop frames. Off-thread is right there: the virtualiser
                // mounts a frame a cell before it can be seen, which is far
                // more lead than the decode needs. On a desktop the archive is
                // decoded and held up front, so sync costs nothing and removes
                // any chance of an empty mount.
                decoding={COARSE ? 'async' : 'sync'}
                // The archival tone, put back on phones — but as filter terms
                // rather than as a layer.
                //
                // A paper texture at 0.2 multiply used to sit over every print
                // and was doing more than adding grain: multiplying by a cream
                // tile warms, darkens and desaturates the photograph underneath.
                // Dropping it for the compositing cost took the wash with it and
                // left the archive looking like stock photography.
                //
                // These fold into the filter `grayscale` already establishes, so
                // they cost nothing — no second layer, no backdrop readback.
                className={`w-full h-full object-cover opacity-90 ${
                  COARSE
                    ? 'grayscale-[0.26] sepia-[0.07] brightness-[0.97] saturate-[0.94]'
                    : 'grayscale-[0.2]'
                } ${canHover ? 'transition-all duration-[2000ms] ease-out group-hover:grayscale-0 group-hover:opacity-100 group-hover:scale-110' : ''}`}
                onError={() => setFailedSrc(src)}
              />
            )}
          </div>
        </motion.div>

        <motion.div
          style={{
            opacity: useTransform(t, (v) => v.textOpacity * (isAnySelected && !isSelected ? 0 : 1)),
            z: 40,
          }}
          className={`mt-3 text-center transition-all duration-700 pointer-events-none ${canHover ? 'group-hover:translate-y-2' : ''}`}
        >
          <h3 className={`font-serif text-[15px] text-neutral-800 italic leading-tight transition-colors duration-500 ${canHover ? 'group-hover:text-neutral-900' : ''}`}>{member.title}</h3>
          <p className={`font-sans text-[8px] uppercase tracking-[0.16em] text-neutral-500 mt-1.5 leading-relaxed transition-colors duration-500 ${canHover ? 'group-hover:text-neutral-700' : ''}`}>{member.subtitle}</p>
        </motion.div>
      </motion.div>
    </motion.div>
  );
});
