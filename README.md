# bolachas-aoty

Bolachas' favorite albums of the year: a public, ranked list page plus a small
admin for building it. Next.js on Vercel, Postgres (Neon) for storage.

- **Public:** `/<year>` (e.g. `/2026`). Each album shows its position, cover, artist, album, label, up to two key tracks (linked to Spotify) and your text. `/` redirects to the newest published year (to `FEATURED_YEAR` while nothing is published), each year has a share card at `/<year>/opengraph-image`, and once more than one year is published the header links between them. A list can carry links (the year's playlists), shown as buttons under the intro and in the WordPress export. A list can also number only its first N albums (the admin's "Number only the first N" box, `unranked_after`): the rest are listed after them in alphabetical order of artist (accents, case and a leading "The" ignored), without a number, in their own section.
- **Finding your way:** every album has a "Link" to itself (`/<year>#album-<id>`, which survives re-ranking). Lists over 25 albums have jump links, and the year links repeat at the bottom. An album whose artist is on another year's list says so, and `/artists` collects everyone on more than one. Names match whole (accents, case and a leading "The" ignored), so a collaboration ("A, B") doesn't count for A. `/robots.txt` and `/sitemap.xml` list the published pages.
- **Today view:** `/<year>/today`, how that year looks to you now. A second ranking over the same albums, with its own publish switch. Once it and the list are both published, both pages get an "At the time | Today" toggle. Each album shows how it moved (up/down N and its old number, or "New"), and a closing section names the albums that fell off. It has its own share card. See "Today view" below.
- **Admin:** `/admin`, behind a single password. It opens the featured year; `/admin?year=2025` (or the year links in the header) edits another. The featured year opens on the list at the time, still being made; every earlier year opens on its Today view (`&view=then` or the toggle switches). It has:
  - a drag-and-drop ranked list (with up/down buttons and "move to #N" too), under a count of how many of its albums have text, key tracks and a Bandcamp page, with a filter for the ones missing any of them (no dragging while filtered)
  - a shortlist of candidates sorted by how much you listened to them. Every album shows its plays and, once spotify-curator's `aoty_history.py` has run, when you last played it
  - Spotify search, to add albums: it only offers full albums released in the list's year (no singles, EPs or compilations). A pasted Spotify album link adds any release.
  - a per-album editor for label, Bandcamp page, key tracks and text. The album title on the public page links to the Bandcamp page, in a new tab, or to the album on Spotify when there is none (spotify-curator's `aoty_bandcamp.py` fills these in for a whole list)
  - a draft preview and a publish toggle
  - an "Export for WordPress" HTML file

- **Shows:** `/admin/shows` (the "Shows" button in the admin), live shows you went to, ranked per year the same way. Admin only for now; nothing about them is public. See "Live shows" below.

The shortlist is seeded from Last.fm listening history by
[spotify-curator](https://github.com/soaresilva/spotify-curator)'s
`aoty_seed.py --push`. A list that's already finished (2025) comes in ranked
from its `aoty_list.py --push`. See "Import contract" below.

## Today view

In `/admin?year=2021`, switch to **Today** and press **Start today's list**. It copies the ranking once; there is no way to copy again or delete it from the admin, so a re-ranking can't be lost by a click. Then reorder, remove albums, and add others: from the original's shortlist and dismissed albums, or from Spotify search (those are marked as discovered later and never show up in the original's shortlist). Publish with the checkbox; later edits are live.

Albums discovered later also come from your listening history: spotify-curator's `aoty_history.py --push` adds, for each year, the albums of that year you played most that never made its list (contract v3, `later: true`). Under "Not on today's list" they can be added, or dismissed into "Dismissed later" (and restored from there). An album wrongly sitting on the original's shortlist or dismissed list can be moved to "Discovered later" with **Found later**. None of this touches the list at the time.

| | At the time | Today |
| --- | --- | --- |
| Ranking | `entries.status`, `position` | `entries.today_position` (NULL = not on it) |
| Album text | `blurb` | `today_note`, or `blurb` when blank |
| Intro, links | `lists.intro`, `links` | `today_intro`, `today_links`, or the original's when blank |
| Number only the first N | `unranked_after` | `today_unranked_after` (copied at start, then separate) |
| Title, cover, label, key tracks, Bandcamp | shared | shared |
| Public when | `published` | `published` and `today_published` |

The original stays editable, and editing it never moves today's ranking. Imports only write the list at the time. Movement is the plain difference between the two numbers, so a new album near the top shows everything below it as down one; no difference is computed from or to an unnumbered place. The derivation is in `lib/views.ts`. spotify-curator's `aoty_bandcamp.py` works from the year's TSV, so albums discovered later get their Bandcamp link by hand.

## Live shows

`/admin/shows?year=2026` ranks the year's live shows the way the admin ranks albums: drag-and-drop list, shortlist, dismissed. One show is one artist's set, so a festival day is several shows. Each has its artist, date, venue, city, country, festival, stage, a link to its setlist.fm page, and your rating out of 10, set with the slider on its row (it saves when you let go; × clears it). The shortlist is best rated first, then by date; the page has scroll anchoring off, so rating a show re-sorts the shortlist without scrolling the window after it.

**Import from setlist.fm** brings in every show you marked as attended there, each in the year of its date, through the setlist.fm API (`SETLISTFM_API_KEY`, `SETLISTFM_USER`). The API gives 20 shows a request, at most 2 requests a second (1440 a day), so a long history doesn't fit in one 60-second function: each call to `/api/admin/shows/import` reads 8 pages from the `page` it is sent and saves them, and the button keeps calling until setlist.fm has no more, showing progress. One press still imports the whole history. New shows land on the shortlist. Re-importing is safe: shows already here get setlist.fm's artist, date, venue, city, country and link again, and keep their order, rating, festival and stage. A ranked show whose date moved to another year goes to that year's shortlist. Shows you un-attend on setlist.fm stay here (dismiss them).

The API has no field for your notes on a show, for the festival a set was part of (the website shows it, the API doesn't) or for its stage, so ratings, festivals and stages are set here, in **Edit**. On an imported show, Edit changes the festival and stage only (correct the rest on setlist.fm and import again).

A festival leaves a trace the API does have: several sets in one city over a few days. When you type a festival in **Edit**, the editor lists the year's other shows in that city within 4 days, by day, and saving sets the festival on the ticked ones too (`POST /api/admin/shows/festival`, all or nothing). The shows that day without a festival start ticked; a day's checkbox ticks all of that day, so a four-day festival is one edit and a few clicks. Names already used that year are offered as you type, so one festival keeps one spelling. The grouping is in `lib/shows.ts`. **Add a show** is for one that isn't on setlist.fm, and everything on it stays editable.

The SQL is in `lib/repo.ts` (table `shows` in `db/schema.sql`, positions 1..N per year), the API client in `lib/setlistfm.ts`. None of it is part of the spotify-curator import contract.

## How it fits together

```
spotify-curator (Pi)                         bolachas-aoty (Vercel)
aoty_seed.py                                 POST /api/admin/import  (Bearer AOTY_IMPORT_TOKEN)
  last.fm scrobbles of the year     ──────▶    upsert into shortlist, never touches your edits
  -> albums -> Spotify -> filter                 │
  -> rank by full-album listens                  ▼
                                             Postgres: lists, entries
                                                 │
                                                 ▼
                                             /<year>  rendered per request (no page cache)
```

- `lib/repo.ts` has all the SQL. Positions are always exactly 1..N. Every move is computed in `lib/order.ts` and written back in one `UPDATE ... FROM unnest(...) WITH ORDINALITY` statement. The unique index on `(list_id, position)` is deferred, so a rewrite never trips on itself mid-statement.
- The public page is deliberately **uncached**: `lib/public.ts` reads Postgres on every visit (one small query). Two caching setups were tried and dropped. With `/2026` prerendered at build, the first request after each edit served the build-time snapshot. With per-request ISR plus `revalidateTag`, Vercel's CDN kept serving the pre-edit page (`x-vercel-cache: STALE`) for many requests after each change. For a low-traffic list, an edit you can't see is the worse failure. `npm run smoke` checks that every edit shows on the very first request.
- Entries have three statuses:
  - `ranked`: on the list.
  - `shortlist`: a candidate.
  - `dismissed`: a candidate you said no to. A re-import doesn't bring it back.
- A list is only visible once you tick **Published**. Before that, `/<year>` shows "No list here" with `noindex`, and **Preview** (logged in) shows the draft.

## Environment variables (Vercel project settings)

| Variable | What |
| --- | --- |
| `DATABASE_URL` | Neon Postgres connection string, set by the Neon integration. `POSTGRES_URL` or a prefixed name (`STORAGE_DATABASE_URL`) also works; see `lib/database-url.mjs` |
| `ADMIN_PASSWORD` | the admin login password |
| `SESSION_SECRET` | at least 32 random characters; signs the session cookie (`openssl rand -hex 32`) |
| `AOTY_IMPORT_TOKEN` | bearer token for `/api/admin/import`; the same value goes in spotify-curator's `.env` |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | any Spotify app (client-credentials flow, no user login); used by "Add an album" |
| `SPOTIFY_MARKET` | optional, default `NL` |
| `FEATURED_YEAR` | optional, default `2026`; the year `/admin` edits, and where `/` goes while nothing is published |
| `SITE_URL` | optional; absolute base URL for share cards (defaults to Vercel's production domain) |
| `SETLISTFM_API_KEY` | setlist.fm API key (setlist.fm → Settings → API); used by the shows admin's "Import from setlist.fm" |
| `SETLISTFM_USER` | the setlist.fm username whose attended shows are imported |

Changing the password or the secret logs out every existing session.

Ten wrong passwords from one address within 15 minutes block further attempts from it until the window passes (`lib/login-limit.ts`). Every response carries a Content-Security-Policy and X-Frame-Options (`lib/security-headers.ts`); adding a third-party script, frame or font means updating the policy there.

## Deploy

1. Push this repo to GitHub (`soaresilva/bolachas-aoty`).
2. In Vercel, use Add New → Project → import the repo. `vercel.json` pins the framework to Next.js and the build command to `npm run vercel-build`. If Settings → Build and Deployment still shows Framework Preset "Other" or an Output Directory override (as on the first import), set it to Next.js and clear the override.
3. In the project, go to Storage → add **Neon** (Marketplace, free plan) and connect it to all environments. This sets `DATABASE_URL`.
4. Add the other env vars above, then redeploy. `npm run vercel-build` applies `db/schema.sql` (idempotent) before `next build`, so the tables exist on the first deploy.
5. Domain: in Settings → Domains add `aoty.bolachas.org`, then create the CNAME Vercel shows at the DNS host. It's a plain CNAME; nothing changes for the bolachas.org certificate.
6. Seed: in spotify-curator's `.env` set `AOTY_SITE_URL=https://aoty.bolachas.org` and `AOTY_IMPORT_TOKEN=<same token>`. Then run `docker compose run --rm spotify-curator python aoty_seed.py --year 2026 --push`.

## Local development

```sh
npm install
docker run -d --name aoty-pg-dev -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=aoty -p 127.0.0.1:55432:5432 postgres:17-alpine
cat > .env.local <<EOF
DATABASE_URL=postgres://postgres:dev@127.0.0.1:55432/aoty
ADMIN_PASSWORD=dev
SESSION_SECRET=$(openssl rand -hex 32)
AOTY_IMPORT_TOKEN=dev-token
SPOTIFY_CLIENT_ID=...
SPOTIFY_CLIENT_SECRET=...
EOF
set -a; . ./.env.local; set +a; npm run migrate
npm run dev      # http://localhost:3000/admin
```

`next build` doesn't touch the database (nothing is prerendered from it), so it runs without `DATABASE_URL`.

## Tests

```sh
npm test         # vitest: SQL runs on PGlite (real Postgres in-process), no services needed
npm run typecheck
npm run lint
npm run smoke    # against a running server: SMOKE_URL, ADMIN_PASSWORD, AOTY_IMPORT_TOKEN
```

`.githooks/pre-commit` runs all three. Enable it once per clone with `git config core.hooksPath .githooks`.

What's covered:
- `tests/order.test.ts`: the pure ordering operations.
- `tests/repo.test.ts`: every repository operation against the real schema. Placement and reordering keep positions at 1..N, stale orders are refused, a re-import preserves your edits and dismissals, imports are all-or-nothing, a ranked import sets the order and refuses bad ranks, and the schema enforces at most two picks.
- `tests/routes.test.ts`: every admin route refuses unauthenticated requests, the import token opens only the import route, the full admin flow works end to end, and bad input returns 400s and 404s.
- `tests/auth.test.ts`, `tests/spotify.test.ts`, `tests/export.test.ts`, `tests/text.test.ts`: sessions, the Spotify client, HTML escaping in the WordPress export, link labels and the admin's `?year`.
- `tests/today.test.ts`: starting copies once, re-ranking keeps 1..N and never moves the original (nor does a re-import move today's), later discoveries stay off the shortlist, the public gets no candidates, and upgrading a database with existing lists keeps every row (against `tests/fixtures/schema_v1.sql`, the schema before the today view).
- `tests/views.test.ts`: the fallbacks, every movement case, the dropped list, and both public views rendered.
- `tests/security-headers.test.ts`: the headers cover every path and `eval` is allowed only in development.
- `tests/shows.test.ts`: reading setlist.fm's data and paging through it (fetch stubbed), import puts shows in their date's year and a re-import keeps your edits, ranking keeps 1..N within each year, a show whose date changes year leaves its old list without a gap, imported shows keep setlist.fm's fields, the festival grouping finds a city's shows within a few days, setting a festival on several shows is all or nothing, and the routes refuse anyone without a session (the import token too).

Test files run one at a time (`fileParallelism: false` in `vitest.config.mts`): each DB suite starts its own PGlite, and several at once got OOM-killed on the Pi.

`scripts/smoke.mjs` is the slower end-to-end check, run before shipping and against production after a deploy. It exercises auth refusals, the album search filter, every edit (both views), publish/unpublish, and that the public page shows each change on the very first request. On a non-local URL it only reads unless `SMOKE_WRITE=1`. Write checks use a scratch 2099 list and delete it at the end; `DELETE /api/admin/lists/2099` is the only delete there is (any other year is refused).

## Import contract (v1, v2 and v3)

`POST /api/admin/import` with `Authorization: Bearer $AOTY_IMPORT_TOKEN`:

```json
{ "version": 1, "year": 2026, "generated_at": "2026-10-28T12:00:00+00:00",
  "candidates": [{ "spotify_album_id": "...", "artist": "...", "album": "...", "label": "...",
                   "release_date": "2026-03-13", "cover_url": "...", "spotify_url": "...",
                   "total_tracks": 10, "scrobbles": 120, "listens": 12.0,
                   "tracks": [{ "id": "...", "name": "...", "track_number": 1, "duration_ms": 180000 }] }] }
```

The reply is `{"created": N, "updated": N, "ranked": N, "year": 2026}`.
- New albums go to the shortlist.
- For albums already present (any status), only `scrobbles`, `listens`, `tracks`, `artist` and `album` are refreshed (a `null` count keeps the stored one; artist and album aren't editable in the admin, so fixing a typo in a list is a re-import). Rank, label, picks, text and dismissals are never touched, so re-running the seed is always safe.

**v2** (`aoty_list.py`, a finished list) is the same shape plus:
- `rank` on a candidate. Ranks must be exactly 1..N. They become the list's order: ranked albums missing from the import go back to the shortlist, and a dismissed album with a rank comes back onto the list. Picks, text and labels are still kept, so a re-import is safe. Candidates without a rank go to the shortlist as in v1.
- `scrobbles` and `listens` may be `null` (a hand-made list has no play counts).
- Optional `picks` (up to two track ids of that album) and `blurb` per candidate, and `links` (`[{label, url}]`, https only) for the list. They only fill what's still empty: the first import sets them, and a re-import never overwrites a pick, text or link you edited. (If you clear one on purpose, the next import fills it again.) The reply reports what was filled: `"filled": {"picks": N, "blurbs": N, "links": true, "unranked_after": true}`. `unranked_after` (list level, optional) works the same way: it is set only while the list has none, so a value you typed in the admin stays.
- `spotify_album_id` may be `ext:<url>` for an album that isn't on Spotify (2025: Frog Eyes and Hotline TNT pulled their catalogs). Its `spotify_url` is then the Bandcamp page, `tracks` is empty (so no key tracks), and the page labels the link by site ("on Bandcamp").

**v3** (`aoty_history.py`, play counts from your whole listening history) is v2 plus, per candidate:
- `later` (optional): a later discovery. A new album with it lands only in the Today view. An album already on the site keeps its side whatever it says: one found at the time stays so (a ranked album is never touched), and a later discovery stays one while each import says `later` (an import without it, like the seed's, makes it part of the original, as in v1 and v2).
- `last_played` (optional ISO date-time, may be `null`): when you last played the album. `null` or absent keeps the stored one.

The import token may also `GET /api/admin/lists/<year>`: `aoty_history.py` reads what's on each year, and sends albums already there with their own artist, album, tracks and `later`, so only the counts and last play change.

v1 payloads can't carry ranks, picks, blurbs, links or null counts; v1 and v2 can't carry `later` or `last_played`. The schema is in `lib/contract.ts`. `contracts/fixtures/aoty_import_v1.json`, `aoty_import_v2.json` and `aoty_import_v3.json` are the shared fixtures: spotify-curator's tests check that `aoty_seed.build_payload`, `aoty_list.build_payload` and `aoty_history`'s payload produce them, and this repo's tests parse and import them. A breaking change needs a new version on both sides.

## WordPress

**Export for WordPress** in the admin downloads `aoty-<year>.html`. Paste its contents into a Custom HTML block. It uses inline styles only, so the theme's fonts and colors still apply, and everything typed in the admin is HTML-escaped.
