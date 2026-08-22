import React from 'react';
import { Memory } from '../types';

interface RecordIndexProps {
  members: Memory[];
  /** Opens the record, exactly as choosing a frame on the wall does. */
  onOpen: (member: Memory) => void;
  undatedLabel: string;
}

/**
 * The album as a list, for anyone who is not using a pointer.
 *
 * Until this existed there was no way to open a single photograph without a
 * mouse or a finger. The record itself has been a proper dialog for a while —
 * announced, labelled, focused on open, dismissed with Escape — but nothing
 * could reach it, so all of that was ceremony around a door with no handle.
 *
 * The obvious fix is to make the frames focusable, and it is the wrong one. The
 * wall mounts about forty-nine frames whose DOM elements are *recycled* between
 * cells as the camera moves: element seven is plate 022 now and plate 004 after
 * a drag. A tab order over those is an arbitrary order that changes underneath
 * the person using it, and focus lands on a different photograph than the one
 * they were reading. Worse than nothing, and convincingly worse — it would pass
 * an automated audit.
 *
 * A list sidesteps all of it. The album has a real order — the one the owner
 * dragged into place in the editor, the one the plate numbers follow — and this
 * is that order, stable, complete, and not tied to where the camera is. Every
 * photograph in the album is two keystrokes from every other.
 *
 * Not hidden from sight, only out of the way: it is the first thing in the tab
 * order and becomes a visible panel the moment anything inside it takes focus.
 * A sighted keyboard visitor needs to see where they are as much as a screen
 * reader needs to be told, and an invisible tab stop that silently swallows
 * forty presses is its own kind of trap.
 */
export const RecordIndex: React.FC<RecordIndexProps> = ({ members, onOpen, undatedLabel }) => {
  if (!members.length) return null;

  return (
    <nav className="record-index" aria-label="All photographs, as a list">
      {/* The canvas pans from the root of the app, so a press that starts here
          has to be stopped from also becoming a drag of the wall behind it —
          the same guard the view switcher carries, for the same reason. */}
      <div className="record-index-panel" onPointerDown={(e) => e.stopPropagation()}>
        <p className="record-index-heading">
          {members.length} photographs. Choose one to open it; the wall behind is
          the same album, arranged for wandering.
        </p>
        <ol className="record-index-list">
          {members.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => onOpen(m)}>
                <span className="record-index-plate">{m.index}</span>
                <span className="record-index-title">{m.title}</span>
                <span className="record-index-date">{m.date || undatedLabel}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
};
