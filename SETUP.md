# Onboarding a client

Two parts: a **one-time setup** you do once ever, and a **per-client runbook**
that takes about fifteen minutes once you have done it twice.

Ongoing cost to the client: **nothing.** Cloudflare Pages is free at this size
with no bandwidth cap, GitHub is free, Sveltia CMS is free and open source.

**Before you start, decide who owns what.** The client owns the GitHub
repository, the Cloudflare account, and the domain. You are a collaborator. If
you set any of these up under your own account "for now", you will be moving
them later, under time pressure, with a live site attached.

---

# Part 1 — One time only

Done once on **your** account. Every album you ever sell reuses it.

## 1.1 Deploy the sign-in worker

Every album needs somewhere to complete the GitHub sign-in handshake. That is
one small Cloudflare Worker.

```bash
git clone https://github.com/sveltia/sveltia-cms-auth.git
cd sveltia-cms-auth
npx wrangler deploy
```

`wrangler` will open a browser to log in the first time. When it finishes it
prints the URL:

```
Published sveltia-cms-auth
  https://sveltia-cms-auth.your-subdomain.workers.dev
```

**Write that URL down.** It goes into two places below and into every client's
config from here on.

> Without this worker, Sveltia falls back to asking the editor to generate a
> GitHub personal access token and paste it in. Do not put that in front of
> somebody who does not write software. This worker is the entire reason they
> get a plain "Sign in with GitHub" button instead.

## 1.2 Register the GitHub OAuth app

Go to **GitHub → Settings → Developer settings → OAuth Apps → New OAuth App**.

| Field | Value |
|---|---|
| Application name | `The Infinity Album` (clients see this on the consent screen — use your business name) |
| Homepage URL | Your website, or the album's marketing page |
| Authorization callback URL | `https://sveltia-cms-auth.your-subdomain.workers.dev/callback` |

The callback URL is your worker URL with **`/callback`** on the end. Getting this
wrong is the single most common failure, and it surfaces much later as a
redirect error during a client's first sign-in.

Click **Register application**, then **Generate a new client secret**. Copy both
the **Client ID** and the **Client Secret** now — the secret is shown once.

## 1.3 Give the worker its credentials

Cloudflare dashboard → **Workers & Pages** → `sveltia-cms-auth` → **Settings** →
**Variables and Secrets**.

| Name | Value | Type |
|---|---|---|
| `GITHUB_CLIENT_ID` | from 1.2 | Secret |
| `GITHUB_CLIENT_SECRET` | from 1.2 | Secret |
| `ALLOWED_DOMAINS` | see below | Text |

`ALLOWED_DOMAINS` is a comma-separated list of the sites permitted to use this
worker. Wildcards match subdomains:

```
vance-album.com, *.smith-family.co.uk, *.pages.dev
```

Include `*.pages.dev` so the Cloudflare preview URL works before the client's
real domain is attached — otherwise you cannot test the editor until DNS has
propagated.

**You add one entry here per client, forever.** It is the only shared thing you
maintain. Put a note in your own calendar for it; forgetting is a silent
failure that looks like a broken sign-in.

## 1.4 Make the template repository

Push this repository to GitHub under your account, then **Settings** → tick
**Template repository**.

That gives you a "Use this template" button and a clean history per client —
they do not inherit your commits, and their album's history is only ever their
own edits.

---

# Part 2 — Per client

## 2.1 Get the client a GitHub account

If they already have one, skip this.

If not, **do it with them, on a call** — do not send a link. It is an email
address, a password, and an email confirmation. Five minutes together now
prevents the most likely way this whole handover stalls.

While you are there:
- Turn on two-factor authentication. GitHub requires it for contributors anyway,
  and doing it later, alone, is where people get locked out.
- Have them save the password somewhere real.

Tell them plainly: *this is the only login for your album, and it is yours, not
mine.*

## 2.2 Create their repository

From your template repo → **Use this template** → **Create a new repository**.

| | |
|---|---|
| Owner | **the client's account** — not yours |
| Name | e.g. `vance-album` |
| Visibility | **Private** |

If you cannot select their account, they need to add you first, or they create
it from the template themselves while you watch. Either is fine.

Then **Settings → Collaborators → Add people** → add yourself with **Write**
access. Accept the invitation from your own email.

> Private matters. The repository holds every photograph at full resolution, and
> a family album is not something to leave publicly listed. The published site
> is public; the source is not.

## 2.3 Deploy it

In **the client's** Cloudflare account: **Workers & Pages** → **Create** →
**Pages** → **Connect to Git** → authorise GitHub → pick the repository.

| Setting | Value |
|---|---|
| Framework preset | **None** |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | *(leave empty)* |

**Do not set NODE_VERSION.** The repository carries a `.node-version` file, and
Cloudflare reads it. This matters: Pages still defaults to Node 18.17.1, which
is below what `@vitejs/plugin-react` and `sharp` will run on, and the build fails
outright with a version error. The file in the repo is what stops that being a
step you have to remember.

Click **Save and Deploy**. First build takes two to three minutes.

You now have a live URL like `vance-album.pages.dev`. Open it. The demo album
should be hanging on the wall.

**If the build fails**, open the log:

| Log says | Cause |
|---|---|
| `Unsupported engine` / `EBADENGINE` | `.node-version` did not get read — set `NODE_VERSION` = `22` in Settings → Environment variables |
| `Could not read public/content/album.json` | The file is missing or was committed malformed |
| `sharp` install error | Almost always the Node version again |

A `NOT SET UP YET` block or a `COULD NOT BE READ` list is **not** a failure —
both are the build reporting something and carrying on. See 2.5 and 2.6.

## 2.4 Attach the domain

Pages project → **Custom domains** → **Set up a domain**.

If the domain is already in the client's Cloudflare account, this is two clicks.
If it is at another registrar, Cloudflare shows the DNS record to add. Certificates
are automatic; allow up to an hour, though it is usually minutes.

## 2.5 Point the editor — and the album — at the domain

Edit `public/admin/config.yml` in the new repository. Three values, all marked
in the file:

```yaml
backend:
  name: github
  repo: their-github-username/vance-album      # 2.2
  branch: main
  base_url: https://sveltia-cms-auth.your-subdomain.workers.dev   # 1.1

site_url: https://vance-album.com              # 2.4
display_url: https://vance-album.com
```

`repo` is `owner/name` exactly as it appears in the GitHub URL — no `https://`,
no `.git`.

Then the same domain goes into `public/content/site.json`, once:

```json
"siteUrl": "https://vance-album.com"
```

No trailing slash. This is what lets the build write an **absolute** address for
the sharing picture, and it is not cosmetic: a root-relative `og:image` is
discarded by WhatsApp, iMessage, Facebook, Slack and X alike, so without it a
link pasted into the family group chat — which is how these albums actually get
shared — arrives as a bare blue link with no picture. On a preview deployment
Cloudflare's own `CF_PAGES_URL` stands in, so cards work on `.pages.dev` before
a domain exists; on a production build the file is what counts.

Then **add their domain to `ALLOWED_DOMAINS`** on the worker (1.3). It is the
step most easily forgotten, because everything else already appears to work.

Commit. Cloudflare rebuilds automatically.

> **The build tells you what is still unset.** Every build prints a
> `NOT SET UP YET` block listing anything still on its template values —
> `OWNER/REPO`, the worker placeholder, an empty `siteUrl`, an album still
> called *The Vance Album* — and what each one breaks. It is a warning, not a
> failure: the deploy at 2.3 has to work before this step exists. Read the build
> log once after this commit and the block should be gone.

## 2.6 Put their content in

Two ways, depending on what they have given you.

**They sent you photographs.** Faster, and the album is theirs on day one:

1. Drop the files into `public/archive/`.
2. Edit `public/content/album.json` — it is a list of objects under
   `"photographs"`. Only four fields are required:

```json
{
  "photographs": [
    {
      "primaryImageUrl": "/archive/the-long-table.jpg",
      "alt": "Fourteen people around a long table in a garden at dusk",
      "title": "The Long Table",
      "subtitle": "Nora's seventieth, and everyone came",
      "date": "2019-07",
      "location": "The garden, Bristol",
      "description": "She said she wanted no fuss...",
      "tags": ["Family bonding", "Summer"],
      "videoUrl": "",
      "gallery": []
    }
  ]
}
```

   `date` is `YYYY-MM`. Do not add an `index` or `id` — plate numbers come from
   the order of the list.

3. Commit. The build resizes everything on its own, and nothing you drop in is
   served as-is: it writes a 600px copy for the wall and a 1600px copy for the
   record view, and those are the only two files any page ever asks for. So
   originals straight off a camera are fine, and so is HEIC — it is converted on
   the way through. A file that cannot be read at all is skipped, named in the
   build log, and shows as one "Plate Missing" frame rather than a failed
   deploy.

**They will fill it in themselves.** Leave the demo content and replace the
first two or three together on a call — they learn the editor on their own
photographs rather than on a tutorial, and you find out immediately whether the
sign-in works.

Either way, set the album's name and tagline in `public/content/site.json`, or
better, do it through the editor while they watch. It is the ideal first demo:
visible, harmless, and obviously theirs.

**Do not hand over an album still called *The Vance Album*.**

### Getting a deleted photograph back

The handbook tells the owner that nothing they remove is lost permanently and
that they should ask. This is what "ask" costs you.

Every save the CMS makes is a commit to their repository, so the entire history
of the album is in GitHub, and a deletion is just the commit that removed a
record from `public/content/album.json`:

```bash
git log --oneline -- public/content/album.json     # find the save before the deletion
git show <sha>:public/content/album.json           # read the record back out
```

Paste the record back into the list in the editor and save. The image file
itself is almost always still in `public/archive/` — the CMS removes the record,
not the upload — so only the JSON needs restoring. If the file did go too,
`git checkout <sha> -- public/archive/<name>` brings it back.

Worth doing once, on purpose, before you hand over. It is a two-minute job you
will otherwise be attempting for the first time while somebody is upset.

## 2.7 Test it as the client, not as yourself

This is the step that catches everything, and the one it is most tempting to
skip because the site already looks finished.

Sign out of GitHub, or open a private window. Then:

1. Go to `https://their-domain.com/admin`
2. Click **Sign in with GitHub** — sign in **as the client's account**
3. Authorise the app when GitHub asks
4. Open **Photographs**, change one caption, click **Save**
5. Wait about a minute, reload the live site, confirm the change

| Symptom | Cause |
|---|---|
| "Redirect URI mismatch" | Callback URL in 1.2 is wrong — it needs `/callback` |
| Sign-in opens then closes with nothing | Domain missing from `ALLOWED_DOMAINS` (1.3) |
| "Repository not found" | `repo` wrong in `config.yml`, or the invitation in 2.2 was never accepted |
| Saves, but the site never changes | Check the Pages build log — the build is failing |
| Editor loads but no fields | `config.yml` did not parse; YAML is whitespace-sensitive |

Then check the album itself **on a phone**, not just a laptop. Open one record
and confirm the photograph fills the frame rather than showing an empty box —
that is the check that proves the thumbnail step ran.

## 2.8 Hand over

Send them [HANDBOOK.md](HANDBOOK.md) and the `/admin` address, and walk them
through one edit while you are both still on the call. Have *them* drive.

Tell them three things directly, because all three look like faults otherwise:

1. **Changes take about a minute**, not instantly.
2. **The wall rearranges itself when you add or remove a photograph.** Which
   picture hangs where is worked out from how many there are. Nothing is lost.
3. **Between 7 and 150 photographs.** The editor enforces it.

---

# What you keep hold of

Nothing they need. The client owns the repository, the hosting, the domain, and
the content. If you disappear tomorrow, the album keeps working and they keep
editing it.

The only shared thing is the sign-in worker, and it holds nothing but an OAuth
registration — no content, no images, no data about anybody. A client who wants
to be fully independent deploys their own copy and changes one line of
`config.yml`.

That this is genuinely walk-away-able is worth saying out loud when you sell it.
Very little sold to non-technical owners is.

---

# Per-client checklist

```
[ ] Client has a GitHub account, 2FA on, password saved
[ ] Repo created from template, under THEIR account, private
[ ] You added as collaborator, invitation accepted
[ ] Cloudflare Pages connected: npm run build -> dist
[ ] First build green, .pages.dev URL loads
[ ] Custom domain attached, certificate issued
[ ] config.yml: repo, base_url, site_url, display_url
[ ] site.json: siteUrl set to the live domain
[ ] Build log shows no NOT SET UP YET block
[ ] Domain added to worker ALLOWED_DOMAINS
[ ] Their content in, or demo content replaced together
[ ] site.json renamed off "The Vance Album"
[ ] Signed in at /admin AS THE CLIENT and made a real edit
[ ] Checked on a phone, opened a record
[ ] Link pasted into a chat shows a picture, not a bare link
[ ] Tab from the address bar reaches the list of photographs
[ ] HANDBOOK.md sent, one edit driven by them on the call
```

---

# Raising the ceiling

The album is capped at 150 photographs, enforced in the editor. Past that the
timeline mounts every card at once with no virtualisation. If a client needs
more, that is the thing to fix first — see the README.
