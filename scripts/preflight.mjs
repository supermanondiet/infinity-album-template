/**
 * Say out loud what is still on its template settings.
 *
 * The album is sold as a template, and the handover has a shape that hides its
 * own omissions: the site builds, deploys, and looks finished long before the
 * editor is pointed at anything. `public/admin/config.yml` ships with
 * OWNER/REPO in it. Miss step 2.5 and every visible thing is perfect — the wall,
 * the photographs, the domain — and only /admin is broken, which is not a page
 * anyone opens again once they have seen it work in setup. The client finds it,
 * alone, some evening weeks later.
 *
 * So the build says so, every time, until it is dealt with.
 *
 * Deliberately not fatal. SETUP.md deploys at 2.3 and configures the editor at
 * 2.5, in that order and for good reason — you want the .pages.dev URL in front
 * of you before you wire the editor to it — so a build that refused to run until
 * config.yml was finished would break the one sequence this is meant to protect.
 * A build log nobody reads is still a better place for this than a support call
 * in six weeks.
 *
 * Runs first in `npm run build`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p) => {
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return '';
  }
};

const config = read(join('public', 'admin', 'config.yml'));
const siteRaw = read(join('public', 'content', 'site.json'));

let site = {};
try {
  site = JSON.parse(siteRaw);
} catch {
  // The head plugin warns about this too, and neither should be fatal: a
  // malformed site.json is a generic head, not a broken album.
}

/**
 * Each entry is something that is still set to what the template shipped with,
 * paired with what it breaks and where the instructions are. The consequence is
 * the part worth writing down — "repo is OWNER/REPO" means nothing at 11pm; "the
 * client cannot sign in to edit their album" means everything.
 */
const checks = [
  {
    when: () => /\bOWNER\/REPO\b/.test(config),
    what: 'admin/config.yml → backend.repo is still OWNER/REPO',
    breaks: 'The editor cannot find the album. Sign-in fails with "Repository not found".',
    fix: 'SETUP.md 2.5 — set it to owner/name exactly as it appears in the GitHub URL.',
  },
  {
    when: () => /YOUR-SUBDOMAIN/.test(config),
    what: 'admin/config.yml → backend.base_url is still a placeholder',
    breaks: 'No "Sign in with GitHub" button. The editor asks for a personal access token instead.',
    fix: 'SETUP.md 1.1 and 2.5 — the sign-in worker URL you deployed once.',
  },
  {
    when: () => /^(site_url|display_url):\s*https:\/\/example\.com\s*$/m.test(config),
    what: 'admin/config.yml → site_url is still example.com',
    breaks: 'The "View site" link in the editor goes nowhere.',
    fix: "SETUP.md 2.5 — the client's live domain.",
  },
  {
    when: () => !String(site.siteUrl || '').trim() && !process.env.CF_PAGES_URL,
    what: 'site.json → siteUrl is empty',
    breaks: 'A link pasted into a chat or a message arrives with no picture.',
    fix: "SETUP.md 2.5 — the client's live domain, https:// and no trailing slash.",
  },
  {
    when: () => /vance/i.test(String(site.siteName || '')),
    what: `site.json → the album is still called "${site.siteName}"`,
    breaks: 'It is somebody else\'s album. This is the one a client notices immediately.',
    fix: 'SETUP.md 2.6 — set it through the editor while they watch.',
  },
];

const found = checks.filter((c) => {
  try {
    return c.when();
  } catch {
    return false;
  }
});

if (found.length) {
  const rule = '─'.repeat(72);
  console.log('');
  console.log(rule);
  console.log(`  NOT SET UP YET — ${found.length} thing${found.length > 1 ? 's' : ''} still on template settings`);
  console.log(rule);
  for (const c of found) {
    console.log('');
    console.log(`  ${c.what}`);
    console.log(`      breaks:  ${c.breaks}`);
    console.log(`      fix:     ${c.fix}`);
  }
  console.log('');
  console.log(`  The album builds and deploys anyway. None of this is visible on the`);
  console.log(`  site itself, which is exactly why it needs saying here.`);
  console.log(rule);
  console.log('');
} else {
  console.log('\n  Preflight: configured.\n');
}
