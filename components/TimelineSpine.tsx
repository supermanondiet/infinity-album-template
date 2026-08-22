import React, { useEffect, useRef, useState } from 'react';
import { motion, useTransform, MotionValue } from 'framer-motion';
import { YearBand, YEAR_PITCH, nearestBand } from '../infiniteField';
import { useSite } from '../SiteContext';

interface TimelineSpineProps {
  bands: YearBand[];
  cameraY: MotionValue<number>;
  onJump: (bandIndex: number) => void;
}

/** One year occupies this much of the ruler. Fixed, so nothing reflows when
 *  the active year grows — only its type size changes, never its box. */
const ROW_H = 46;

/**
 * The spine, the year, and the index are one object.
 *
 * Every year in the album is listed down the axis, and the ruler slides in
 * proportion to the camera — so the list is a scale model of the canvas rather
 * than a separate control pointing at it. Whichever year is on the centreline
 * is the year you are looking at, rendered large and dark; the rest recede.
 *
 * Because the ruler is pinned to the viewport, panning right along a year's
 * photographs leaves it untouched. It only moves when you move between years.
 */
export const TimelineSpine: React.FC<TimelineSpineProps> = ({ bands, cameraY, onJump }) => {
  const site = useSite();
  const [active, setActive] = useState(0);
  const last = useRef(0);

  useEffect(() => {
    if (!bands.length) return;
    const sync = () => {
      const next = nearestBand(bands, cameraY.get());
      if (next === last.current) return;
      last.current = next;
      setActive(next);
    };
    sync();
    const unsub = cameraY.on('change', sync);
    return () => unsub();
  }, [bands, cameraY]);

  // Lanes are YEAR_PITCH apart on the canvas and ROW_H apart on the ruler, so
  // the ruler tracks the camera continuously rather than snapping year to year.
  // Measured from the first lane, wherever the timeline happens to be laid down
  // — it is pinned to a photograph, not to the origin of the world.
  const datum = bands.length ? bands[0].centreY : 0;
  const shift = useTransform(cameraY, (y: number) => -((y - datum) / YEAR_PITCH) * ROW_H);

  if (!bands.length) return null;

  const fade = 'linear-gradient(to bottom, transparent 0%, black 16%, black 84%, transparent 100%)';

  return (
    <motion.div
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      // Held back so the ruler resolves as the camera settles on a year, rather
      // than arriving before the photographs it is indexing.
      transition={{ duration: 0.9, delay: 0.55, ease: [0.22, 1, 0.36, 1] }}
      exit={{ opacity: 0, x: -16, transition: { duration: 0.35, delay: 0 } }}
      className="fixed inset-y-0 left-6 sm:left-12 z-[95] pointer-events-none flex items-center"
    >
      {/* the axis */}
      <div className="absolute inset-y-0 left-0 w-[1px] bg-gradient-to-b from-transparent via-neutral-300 to-transparent" />

      {/* you are here */}
      <div className="absolute left-0 top-1/2 -translate-y-1/2 -ml-[5px] w-[11px] h-[11px] rounded-full bg-neutral-900 z-10" />

      {/* No pointer handling of its own. The canvas is dragged from the root,
          so anything this element swallowed would be canvas the user could not
          reach — and on a phone this box is a third of the screen. */}
      <nav
        aria-label={site.nav.jumpAria}
        className="relative h-[78vh] w-40 sm:w-56 overflow-hidden pointer-events-none"
        style={{ maskImage: fade, WebkitMaskImage: fade }}
      >
        <motion.ul
          className="absolute left-0 top-1/2 w-full"
          style={{ y: shift, marginTop: -ROW_H / 2 }}
        >
          {bands.map((band, k) => {
            const isActive = k === active;
            return (
              <li key={band.year} style={{ height: ROW_H }} className="flex items-center">
                <button
                  type="button"
                  aria-current={isActive ? 'true' : undefined}
                  // The year you are already on is a label, not a control:
                  // tapping it does nothing, and it sits dead centre where the
                  // thumb wants to start dragging. Only the others take input,
                  // and only across their own width — `w-full` made every row a
                  // 176px bar with nothing in most of it.
                  disabled={isActive}
                  onClick={() => onJump(k)}
                  className="group pointer-events-auto disabled:pointer-events-none flex items-center gap-4 pl-4 pr-3 h-full w-auto text-left
                             focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900"
                >
                  <motion.span
                    animate={{ width: isActive ? 30 : 12 }}
                    transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    className={`h-[1px] block shrink-0 transition-colors duration-300
                      ${isActive ? 'bg-neutral-900' : 'bg-neutral-300 group-hover:bg-neutral-500'}`}
                  />
                  <span
                    className={`block leading-none tabular-nums transition-all duration-500 ease-[0.22,1,0.36,1]
                      ${isActive
                        ? 'font-serif italic text-[34px] sm:text-[40px] text-neutral-900'
                        : 'font-sans text-[12px] tracking-[0.12em] text-neutral-500 group-hover:text-neutral-800'}`}
                  >
                    {/* Year 0 is the band for photographs whose date could not
                        be read. It is a real lane holding real photographs, so
                        it is labelled rather than hidden — but "0" is not a year
                        and reads as a bug when it lands on the centreline. */}
                    {band.year > 0 ? band.year : site.undatedLabel}
                  </span>
                  {isActive && (
                    <span className="font-sans text-[9px] uppercase tracking-[0.2em] text-neutral-500 self-end mb-1 whitespace-nowrap">
                      {band.members.length} {band.members.length === 1 ? 'photo' : 'photos'}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </motion.ul>
      </nav>
    </motion.div>
  );
};
