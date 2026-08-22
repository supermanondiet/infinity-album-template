import path from 'path';
import { readFileSync } from 'fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Put the owner's words into the document head.
 *
 * The title, the description and the sharing card are the one part of the site
 * React never gets to touch: they are read out of the served HTML by crawlers
 * and by the chat window someone pastes the link into, long before any script
 * runs. So they cannot come from the same fetch everything else does — they have
 * to be in the file, which means substituting them at build time.
 *
 * The old head had them typed out, including a count and a year range that were
 * already stale. It also carried a comment warning that Vite scans comments for
 * asset references, so a stylesheet link written out inside one gets put back
 * into the built HTML. The same is true here: describe the tags, do not spell
 * them out.
 */
const siteHead = (): Plugin => ({
  name: 'site-head',
  transformIndexHtml: {
    order: 'pre',
    handler(html) {
      let site: Record<string, string> = {};
      try {
        site = JSON.parse(readFileSync(path.resolve(__dirname, 'public/content/site.json'), 'utf8'));
      } catch {
        // A missing or unparseable site.json leaves the placeholders in the
        // markup rather than failing the build. The page still renders; the
        // head is simply generic, and the console below says why.
        console.warn('[site-head] public/content/site.json could not be read; head left as-is.');
        return html;
      }

      const escape = (s: unknown) =>
        String(s ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');

      /**
       * Where this album lives, with no trailing slash.
       *
       * `siteUrl` is set once at handover and is the only thing here that cannot
       * be derived. Cloudflare exports CF_PAGES_URL on every build, so a preview
       * deployment gets working cards before a domain has been attached — but the
       * file wins, because CF_PAGES_URL on a production build is the .pages.dev
       * address rather than the domain the owner actually gives people.
       */
      const origin = String(site.siteUrl || process.env.CF_PAGES_URL || '').replace(/\/+$/, '');

      /**
       * Sharing cards need an absolute URL. This is not a nicety.
       *
       * og:image was a root-relative path, which every one of WhatsApp, iMessage,
       * Facebook, Slack and X discards outright — so an album pasted into a
       * family group chat, which is the entire way these things get shared,
       * arrived as a bare link with no picture. It looked like the album had no
       * card rather than like the tag was malformed, which is why it survived so
       * long.
       *
       * The path is also swung onto the 1600px derivative when it points into the
       * archive: the uploaded file behind it can be 8MB, and the scrapers that
       * read these have size ceilings well under that.
       */
      const absolute = (p: unknown) => {
        const s = String(p ?? '').trim();
        if (!s) return '';
        if (/^https?:\/\//i.test(s)) return s;
        if (!origin) return '';
        const large = s.startsWith('/archive/')
          ? s.replace('/archive/', '/archive/lg/').replace(/\.[^./]+$/, '') + '.jpg'
          : s;
        return origin + (large.startsWith('/') ? large : `/${large}`);
      };

      const derived: Record<string, string> = {
        ...site,
        ogImage: absolute(site.ogImage),
        // The description doubles as the card's alt text — a blind visitor being
        // read a link preview gets the same sentence as the search result — and
        // is dropped along with the picture when there is no picture to describe,
        // so the strip below takes the pair together.
        ogImageAlt: absolute(site.ogImage) ? String(site.metaDescription ?? '') : '',
        canonical: origin,
      };

      // Placeholders name their key exactly as site.json spells it, so there is
      // no casing convention to remember in two places.
      let out = html.replace(/%SITE_(\w+)%/g, (whole, key: string) =>
        key in derived ? escape(derived[key]) : whole
      );

      /*
        Drop the tags that ended up with nothing in them.

        Every one of these is optional — an album with no sharing picture, or one
        deployed before `siteUrl` was filled in, is a legitimate state. An empty
        `content=""` is worse than an absent tag, though: a scraper that finds
        og:image and cannot fetch it will not go looking for a fallback, so a
        blank one actively suppresses the card the description alone would have
        produced.
      */
      out = out.replace(/^[ \t]*<(?:meta|link)\b[^>]*(?:content|href)=""[^>]*>[ \t]*\r?\n/gm, '');

      if (!origin) {
        console.warn(
          '[site-head] No siteUrl in site.json and no CF_PAGES_URL. Sharing cards ' +
          'will have no picture — see SETUP.md 2.5.'
        );
      }

      return out;
    },
  },
});

export default defineConfig({
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
  plugins: [react(), siteHead()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    }
  }
});
