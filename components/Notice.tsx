import React from 'react';

/**
 * The page the album shows when it cannot show the album.
 *
 * There were two ways to end up looking at nothing, and both of them looked
 * identical to a visitor: a blank cream screen, holding, forever.
 *
 * The first was a render that threw. Nothing wrapped the app, so React unmounted
 * the whole tree and left an empty <div id="root"> — the standard behaviour, and
 * a reasonable default for an application whose users can open a console. This
 * one is opened by somebody's grandmother from a link in a message.
 *
 * The second was an album that could not be read. `loadAlbum` is deliberately
 * incapable of throwing — one malformed record must never take down a family's
 * album — so a failed fetch returns an empty list and the wall correctly hangs
 * nothing. Correct, and indistinguishable from a site that is simply broken.
 *
 * Neither can be repaired from here. What can be done is to say which of the two
 * it is, in words, so that the owner has something to relay when they are asked
 * why the album is not working — and so that a visitor knows to try again rather
 * than assume the family stopped paying for it.
 *
 * Deliberately plain: no motion, no context, no fonts it cannot count on. This
 * renders in the state where something else has already gone wrong.
 */

const Panel: React.FC<{ heading: string; children: React.ReactNode }> = ({ heading, children }) => (
  <div
    role="alert"
    style={{
      position: 'fixed',
      inset: 0,
      zIndex: 2000,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '2rem',
      background: '#F9F6F1',
      color: '#171717',
    }}
  >
    <div style={{ maxWidth: '32rem', textAlign: 'center' }}>
      <h1
        style={{
          fontFamily: "'EB Garamond', Georgia, serif",
          fontStyle: 'italic',
          fontWeight: 400,
          fontSize: 'clamp(1.75rem, 5vw, 2.5rem)',
          letterSpacing: '-0.02em',
          margin: 0,
        }}
      >
        {heading}
      </h1>
      <div
        style={{
          width: '4rem',
          height: 1,
          background: '#d4d4d4',
          margin: '2rem auto',
        }}
      />
      <div
        style={{
          fontFamily: "'Inter', system-ui, sans-serif",
          fontWeight: 300,
          fontSize: '0.9375rem',
          lineHeight: 1.7,
          color: '#525252',
        }}
      >
        {children}
      </div>
    </div>
  </div>
);

const reload = () => window.location.reload();

const linkStyle: React.CSSProperties = {
  background: 'none',
  border: 0,
  padding: 0,
  font: 'inherit',
  color: '#171717',
  textDecoration: 'underline',
  textUnderlineOffset: '0.25em',
  cursor: 'pointer',
};

/**
 * What a visitor sees when the album is there but empty, or could not be read.
 *
 * `failed` separates the two, because the right advice is different: a fetch
 * that failed is worth trying again, and an album with nothing in it is not.
 */
export const EmptyAlbum: React.FC<{ failed: boolean }> = ({ failed }) =>
  failed ? (
    <Panel heading="The album could not be loaded">
      <p style={{ margin: 0 }}>
        The photographs did not arrive. This is usually a connection that dropped
        part way.{' '}
        <button type="button" onClick={reload} style={linkStyle}>
          Try again
        </button>
        .
      </p>
      <p style={{ marginBottom: 0 }}>
        If it keeps happening, let the album&rsquo;s owner know — the album itself
        is fine, something between here and it is not.
      </p>
    </Panel>
  ) : (
    <Panel heading="Nothing here yet">
      <p style={{ margin: 0 }}>
        This album has no photographs in it. Once its owner adds some, they will
        be hanging here.
      </p>
    </Panel>
  );

/**
 * Catches a render that threw and puts words on the screen instead of nothing.
 *
 * A class, because that is still the only thing React lets catch an error during
 * render. There is no retry beyond reloading: whatever state broke the render is
 * held in the tree that has just been discarded, and offering a button that
 * re-throws would be worse than offering none.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: unknown) {
    // Nobody is watching a console on the machine this matters on, but somebody
    // will be by the time it is reported.
    console.error('[album] the album stopped drawing.', error, info);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <Panel heading="The album has stopped">
        <p style={{ margin: 0 }}>
          Something went wrong while drawing the photographs.{' '}
          <button type="button" onClick={reload} style={linkStyle}>
            Reload the album
          </button>
          .
        </p>
        <p style={{ marginBottom: 0 }}>
          If it happens again, tell the album&rsquo;s owner what you were doing
          just before it stopped. Nothing has been lost.
        </p>
      </Panel>
    );
  }
}
