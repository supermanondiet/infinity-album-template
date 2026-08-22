import React from 'react';
import { Ordering } from '../infiniteField';
import { COARSE } from '../device';
import { useSite } from '../SiteContext';

interface NavigationProps {
  order: Ordering;
  onSetOrder: (order: Ordering) => void;
  /** True while the wall is re-sorting. The control owns the camera until it lands. */
  busy?: boolean;
  /** Tagline and year range, composed from the album itself. See App.tsx. */
  dateline: string;
}

/**
 * The wordmark is a label only, so the nav is transparent to pointers and
 * dragging across it pans the canvas. Only the order control takes input, and
 * it stops pointer events reaching the canvas so clicking it never starts a pan.
 */
export const Navigation: React.FC<NavigationProps> = ({ order, onSetOrder, busy = false, dateline }) => {
  const site = useSite();

  const options: { value: Ordering; label: string }[] = [
    { value: 'album', label: site.views.album },
    { value: 'chronological', label: site.views.chronological },
  ];

  return (
  <nav className="fixed top-8 left-8 z-[120] pointer-events-none flex flex-col items-start gap-5">
    <div className="flex flex-col text-left">
      <span className="font-serif italic text-xl text-neutral-900 leading-none">{site.siteName}</span>
      <span className="font-sans text-[6px] uppercase tracking-[0.4em] text-neutral-400 mt-1">{dateline}</span>
    </div>

    <div
      role="group"
      aria-label={site.nav.orderAria}
      aria-busy={busy || undefined}
      // A backdrop filter is recomputed whenever what is behind it moves — which
      // here is the entire field, every frame of every drag. Opaque on a phone.
      className={`pointer-events-auto flex border border-neutral-300 ${COARSE ? 'bg-[#F9F6F1]' : 'bg-[#F9F6F1]/70 backdrop-blur-sm'}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {options.map(({ value, label }) => {
        const active = order === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={active}
            // Disabled rather than ignored, so a second click mid-flight cannot
            // strand half the wall between two layouts.
            disabled={busy && !active}
            onClick={() => onSetOrder(value)}
            className={`px-3.5 py-2 font-sans text-[11px] uppercase tracking-[0.16em] transition-colors duration-300
              focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900
              ${active
                ? 'bg-neutral-900 text-white'
                : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-900/5 disabled:text-neutral-400 disabled:hover:bg-transparent disabled:cursor-default'}`}
          >
            {label}
          </button>
        );
      })}
    </div>
  </nav>
  );
};
