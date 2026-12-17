import type { Candidate, ImportPayload } from "./contract";
import type { Db } from "./db";
import { checkPermutation, placeAt, without } from "./order";
import type { ImportedShow } from "./setlistfm";
import type { Appearance, Entry, List, ListWithEntries, Show, ShowYear } from "./types";

export class NotFound extends Error {}
export class Invalid extends Error {}

const ENTRY_FIELDS = [
  "id", "status", "position", "spotify_album_id", "artist", "album", "label", "release_date",
  "cover_url", "spotify_url", "bandcamp_url", "tracks", "picks", "blurb", "scrobbles", "listens",
  "today_position", "today_note", "added_later", "last_played",
];
/** The entry columns as selected, from table alias `t` ("" or "e."): the
 * last play as an ISO string in UTC, the same in tests and production. */
const columns = (t = "") =>
  ENTRY_FIELDS.map((f) =>
    f === "last_played" ? `to_char(${t}last_played AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS last_played` : `${t}${f}`,
  ).join(", ");
const ENTRY_COLUMNS = columns();

export function defaultTitle(year: number) {
  return `Favorite albums of ${year}`;
}

export async function getList(db: Db, year: number): Promise<List | null> {
  const [row] = await db.query<List>(
    `SELECT id, year, title, intro, published, links, unranked_after,
       today_started_at IS NOT NULL AS today_started, today_published, today_intro, today_links, today_unranked_after
     FROM lists WHERE year = $1`,
    [year],
  );
  return row ?? null;
}

export async function ensureList(db: Db, year: number): Promise<List> {
  await db.query(
    "INSERT INTO lists (year, title) VALUES ($1, $2) ON CONFLICT (year) DO NOTHING",
    [year, defaultTitle(year)],
  );
  return (await getList(db, year))!;
}

export async function getListWithEntries(db: Db, year: number): Promise<ListWithEntries | null> {
  const list = await getList(db, year);
  if (!list) return null;
  const rows = await db.query<Entry>(
    `SELECT ${ENTRY_COLUMNS} FROM entries WHERE list_id = $1
     ORDER BY position NULLS LAST, listens DESC NULLS LAST, artist, album`,
    [list.id],
  );
  return {
    ...list,
    ranked: rows.filter((e) => e.status === "ranked"),
    shortlist: rows.filter((e) => e.status === "shortlist" && !e.added_later),
    dismissed: rows.filter((e) => e.status === "dismissed" && !e.added_later),
    today: rows.filter((e) => e.today_position !== null).sort((a, b) => a.today_position! - b.today_position!),
    later: rows.filter((e) => e.added_later && e.status !== "dismissed"),
    later_dismissed: rows.filter((e) => e.added_later && e.status === "dismissed"),
  };
}

export async function updateList(
  db: Db,
  year: number,
  patch: Partial<Omit<List, "id" | "year" | "today_started">>,
): Promise<List> {
  const list = await ensureList(db, year);
  const next = { ...list, ...patch };
  if (next.today_published && !list.today_started) throw new Invalid("start today's list before publishing it");
  await db.query(
    `UPDATE lists SET title = $2, intro = $3, published = $4, links = $5::jsonb, unranked_after = $6,
       today_published = $7, today_intro = $8, today_links = $9::jsonb, today_unranked_after = $10, updated_at = now()
     WHERE id = $1`,
    [
      list.id, next.title, next.intro, next.published, JSON.stringify(next.links), next.unranked_after,
      next.today_published, next.today_intro, JSON.stringify(next.today_links), next.today_unranked_after,
    ],
  );
  return (await getList(db, year))!;
}

/** Removes a list and, by cascade, its entries. */
export async function deleteList(db: Db, year: number) {
  const rows = await db.query("DELETE FROM lists WHERE year = $1 RETURNING id", [year]);
  if (rows.length === 0) throw new NotFound(`no list for ${year}`);
}

async function rankedOrder(db: Db, listId: number): Promise<number[]> {
  const rows = await db.query<{ id: number }>(
    "SELECT id FROM entries WHERE list_id = $1 AND status = 'ranked' ORDER BY position",
    [listId],
  );
  return rows.map((r) => r.id);
}

/** Makes `order` the ranked list, #1 first: one statement, so the deferred
 * unique(list_id, position) constraint only sees the final positions. */
async function writeOrder(db: Db, listId: number, order: number[]) {
  if (order.length === 0) return;
  await db.query(
    `UPDATE entries e SET status = 'ranked', position = v.ord, updated_at = now()
     FROM unnest($2::int[]) WITH ORDINALITY AS v(id, ord)
     WHERE e.id = v.id AND e.list_id = $1`,
    [listId, order],
  );
}

export async function reorder(db: Db, year: number, ids: number[]) {
  return db.tx(async (tx) => {
    const list = await getList(tx, year);
    if (!list) throw new NotFound(`no list for ${year}`);
    const problem = checkPermutation(await rankedOrder(tx, list.id), ids);
    if (problem) throw new Invalid(problem);
    await writeOrder(tx, list.id, ids);
  });
}

async function entryWithList(db: Db, id: number) {
  const [row] = await db.query<Entry & { list_id: number; year: number }>(
    `SELECT ${columns("e.")}, e.list_id, l.year
     FROM entries e JOIN lists l ON l.id = e.list_id WHERE e.id = $1`,
    [id],
  );
  if (!row) throw new NotFound(`no entry ${id}`);
  return row;
}

/** Puts an entry at a rank (shifting the others), back on the shortlist,
 * or dismissed. Returns the list's year.  */
export async function placeEntry(db: Db, id: number, place: number | "shortlist" | "dismissed") {
  return db.tx(async (tx) => {
    const entry = await entryWithList(tx, id);
    const order = await rankedOrder(tx, entry.list_id);
    await tx.query("UPDATE entries SET added_later = false WHERE id = $1", [id]);
    if (typeof place === "number") {
      await writeOrder(tx, entry.list_id, placeAt(order, id, place));
    } else {
      await tx.query(
        "UPDATE entries SET status = $2, position = NULL, updated_at = now() WHERE id = $1",
        [id, place],
      );
      await writeOrder(tx, entry.list_id, without(order, id));
    }
    return entry.year;
  });
}

export async function updateEntry(
  db: Db,
  id: number,
  patch: { blurb?: string; label?: string; picks?: string[]; bandcamp_url?: string; today_note?: string },
) {
  const entry = await entryWithList(db, id);
  if (patch.picks) {
    const ids = new Set(entry.tracks.map((t) => t.id));
    if (new Set(patch.picks).size !== patch.picks.length) throw new Invalid("the same track twice");
    if (patch.picks.some((p) => !ids.has(p))) throw new Invalid("pick is not a track on this album");
  }
  await db.query(
    `UPDATE entries SET blurb = $2, label = $3, picks = $4::jsonb, bandcamp_url = $5, today_note = $6, updated_at = now()
     WHERE id = $1`,
    [
      id, patch.blurb ?? entry.blurb, patch.label ?? entry.label, JSON.stringify(patch.picks ?? entry.picks),
      patch.bandcamp_url ?? entry.bandcamp_url, patch.today_note ?? entry.today_note,
    ],
  );
  return entry.year;
}

type NewEntry = Omit<Candidate, "total_tracks" | "scrobbles" | "listens"> & {
  scrobbles?: number | null;
  listens?: number | null;
};

/** Adds an album to the shortlist. An album already on the list is left
 * where it is, except a dismissed one, which comes back to the shortlist
 * (adding it by hand means you changed your mind).
 *
 * `later` is an add from the today view: a new album is marked as discovered
 * afterwards, and one already there is not touched at all. Adding from the
 * original view makes a later discovery part of the original shortlist. */
export async function addEntry(db: Db, year: number, album: NewEntry, { later = false } = {}): Promise<Entry> {
  const list = await ensureList(db, year);
  await db.query(
    `INSERT INTO entries (list_id, spotify_album_id, artist, album, label, release_date,
       cover_url, spotify_url, tracks, scrobbles, listens, added_later)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12)
     ON CONFLICT (list_id, spotify_album_id) DO UPDATE
       SET status = CASE WHEN entries.status = 'dismissed' AND NOT EXCLUDED.added_later THEN 'shortlist' ELSE entries.status END,
           added_later = entries.added_later AND EXCLUDED.added_later`,
    [
      list.id, album.spotify_album_id, album.artist, album.album, album.label, album.release_date,
      album.cover_url, album.spotify_url, JSON.stringify(album.tracks),
      album.scrobbles ?? null, album.listens ?? null, later,
    ],
  );
  const [row] = await db.query<Entry>(
    `SELECT ${ENTRY_COLUMNS} FROM entries WHERE list_id = $1 AND spotify_album_id = $2`,
    [list.id, album.spotify_album_id],
  );
  return row;
}

/** The ranks of a v2 import, checked: null if no candidate has one, else
 * the album ids in rank order. Ranks must be exactly 1..N and an album may
 * appear only once in the payload. */
export function importedOrder(payload: ImportPayload): string[] | null {
  const ids = payload.candidates.map((c) => c.spotify_album_id);
  const dupe = ids.find((id, i) => ids.indexOf(id) !== i);
  if (dupe) throw new Invalid(`album ${dupe} is in the import twice`);
  const ranked = payload.candidates.filter((c) => c.rank !== undefined);
  if (ranked.length === 0) return null;
  const sorted = [...ranked].sort((a, b) => a.rank! - b.rank!);
  sorted.forEach((c, i) => {
    if (c.rank !== i + 1) throw new Invalid(`ranks must be 1..${ranked.length} with no gaps or repeats`);
  });
  return sorted.map((c) => c.spotify_album_id);
}

/** Applies an import. New albums land on the shortlist; albums already
 * there (in any status) only get their play counts and tracklist
 * refreshed (a null play count keeps the old one), and so are artist and
 * album, which the admin can't edit: fixing a typo in the list's own
 * spelling is a re-import. Rank, picks, text,
 * label and dismissals are yours and never touched, so re-running the
 * seed is always safe.
 *
 * A v2 import with ranks is a finished list: those ranks become the
 * list's order, and albums ranked before but not in it go back to the
 * shortlist. Re-running it is safe too: picks, text and labels stay.
 *
 * A v2 import's picks, blurbs and links only fill what's still empty:
 * the first import sets them, later ones never overwrite an edit.
 *
 * Imports describe the list at the time: today's ranking, notes and
 * settings are never written. A v3 candidate with `later` is a later
 * discovery: a new album lands only in the Today view. An album already
 * there keeps its side: one found at the time stays so, and a later
 * discovery stays one only while every import says `later` (the seed's
 * imports, without it, make it part of the original, as before).
 * `last_played` replaces the stored one; null or absent keeps it. */
export async function importCandidates(db: Db, payload: ImportPayload) {
  const order = importedOrder(payload);
  return db.tx(async (tx) => {
    const list = await ensureList(tx, payload.year);
    let created = 0;
    let updated = 0;
    let filledPicks = 0;
    let filledBlurbs = 0;
    const entryIds = new Map<string, number>();
    for (const c of payload.candidates) {
      const [row] = await tx.query<{ id: number; inserted: boolean }>(
        `INSERT INTO entries (list_id, spotify_album_id, artist, album, label, release_date,
           cover_url, spotify_url, tracks, scrobbles, listens, added_later, last_played)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13)
         ON CONFLICT (list_id, spotify_album_id) DO UPDATE
           SET scrobbles = COALESCE(EXCLUDED.scrobbles, entries.scrobbles),
               listens = COALESCE(EXCLUDED.listens, entries.listens),
               artist = EXCLUDED.artist, album = EXCLUDED.album,
               tracks = EXCLUDED.tracks, added_later = entries.added_later AND EXCLUDED.added_later,
               last_played = COALESCE(EXCLUDED.last_played, entries.last_played), updated_at = now()
         RETURNING id, (xmax = 0) AS inserted`,
        [
          list.id, c.spotify_album_id, c.artist, c.album, c.label, c.release_date,
          c.cover_url, c.spotify_url, JSON.stringify(c.tracks), c.scrobbles, c.listens,
          c.later ?? false, c.last_played ?? null,
        ],
      );
      entryIds.set(c.spotify_album_id, row.id);
      if (row.inserted) created++;
      else updated++;
      if (c.picks?.length) {
        filledPicks += (await tx.query(
          "UPDATE entries SET picks = $2::jsonb WHERE id = $1 AND picks = '[]'::jsonb RETURNING id",
          [row.id, JSON.stringify(c.picks)],
        )).length;
      }
      if (c.blurb) {
        filledBlurbs += (await tx.query(
          "UPDATE entries SET blurb = $2 WHERE id = $1 AND blurb = '' RETURNING id",
          [row.id, c.blurb],
        )).length;
      }
    }
    const filledLinks = payload.links?.length
      ? (await tx.query(
          "UPDATE lists SET links = $2::jsonb WHERE id = $1 AND links = '[]'::jsonb RETURNING id",
          [list.id, JSON.stringify(payload.links)],
        )).length > 0
      : false;
    const filledUnranked = payload.unranked_after
      ? (await tx.query(
          "UPDATE lists SET unranked_after = $2 WHERE id = $1 AND unranked_after IS NULL RETURNING id",
          [list.id, payload.unranked_after],
        )).length > 0
      : false;
    if (order) {
      const ids = order.map((albumId) => entryIds.get(albumId)!);
      await tx.query(
        `UPDATE entries SET status = 'shortlist', position = NULL, updated_at = now()
         WHERE list_id = $1 AND status = 'ranked' AND NOT (id = ANY($2::int[]))`,
        [list.id, ids],
      );
      await writeOrder(tx, list.id, ids);
    }
    return {
      created, updated, ranked: order?.length ?? 0,
      filled: { picks: filledPicks, blurbs: filledBlurbs, links: filledLinks, unranked_after: filledUnranked },
    };
  });
}

async function todayOrder(db: Db, listId: number): Promise<number[]> {
  const rows = await db.query<{ id: number }>(
    "SELECT id FROM entries WHERE list_id = $1 AND today_position IS NOT NULL ORDER BY today_position",
    [listId],
  );
  return rows.map((r) => r.id);
}

/** writeOrder for today's list. Leaves status and position alone. */
async function writeTodayOrder(db: Db, listId: number, order: number[]) {
  if (order.length === 0) return;
  await db.query(
    `UPDATE entries e SET today_position = v.ord, updated_at = now()
     FROM unnest($2::int[]) WITH ORDINALITY AS v(id, ord)
     WHERE e.id = v.id AND e.list_id = $1`,
    [listId, order],
  );
}

async function startedList(db: Db, year: number): Promise<List> {
  const list = await getList(db, year);
  if (!list) throw new NotFound(`no list for ${year}`);
  if (!list.today_started) throw new Invalid(`today's list for ${year} hasn't been started`);
  return list;
}

/** Creates today's list as a copy of the original. Only ever once: starting
 * again would overwrite the re-ranking. */
export async function startToday(db: Db, year: number) {
  return db.tx(async (tx) => {
    const list = await getList(tx, year);
    if (!list) throw new NotFound(`no list for ${year}`);
    // The condition and the row lock make a double submit copy only once.
    const claimed = await tx.query(
      `UPDATE lists SET today_started_at = now(), today_unranked_after = unranked_after, updated_at = now()
       WHERE id = $1 AND today_started_at IS NULL RETURNING id`,
      [list.id],
    );
    if (claimed.length === 0) throw new Invalid(`today's list for ${year} is already started`);
    await tx.query("UPDATE entries SET today_position = position WHERE list_id = $1 AND status = 'ranked'", [list.id]);
  });
}

export async function reorderToday(db: Db, year: number, ids: number[]) {
  return db.tx(async (tx) => {
    const list = await startedList(tx, year);
    const problem = checkPermutation(await todayOrder(tx, list.id), ids);
    if (problem) throw new Invalid(problem);
    await writeTodayOrder(tx, list.id, ids);
  });
}

/** Puts an entry at a rank on today's list (shifting the others), or takes
 * it off. The original list is not affected.
 *
 * Also sorts the albums that only matter today, with or without today's
 * list started: "later" marks an album that wasn't ranked at the time as
 * discovered later (off the original shortlist and dismissed list),
 * "dismissed" says no to a later discovery (off today's list too), and
 * "shortlist" brings a dismissed one back. */
export async function placeToday(db: Db, id: number, place: number | "off" | "later" | "dismissed" | "shortlist") {
  return db.tx(async (tx) => {
    const entry = await entryWithList(tx, id);
    if (place === "later" || place === "dismissed" || place === "shortlist") {
      if (place === "later" && entry.status === "ranked") throw new Invalid("a ranked album was on the list at the time");
      if (place !== "later" && !entry.added_later) throw new Invalid("only a later discovery is dismissed or restored here");
      if (place === "dismissed" && entry.today_position !== null) {
        await tx.query("UPDATE entries SET today_position = NULL WHERE id = $1", [id]);
        await writeTodayOrder(tx, entry.list_id, without(await todayOrder(tx, entry.list_id), id));
      }
      await tx.query(
        `UPDATE entries SET added_later = true, status = CASE WHEN $2 = 'later' THEN status ELSE $2 END, updated_at = now()
         WHERE id = $1`,
        [id, place],
      );
      return entry.year;
    }
    await startedList(tx, entry.year);
    const order = await todayOrder(tx, entry.list_id);
    if (typeof place === "number") {
      await writeTodayOrder(tx, entry.list_id, placeAt(order, id, place));
    } else {
      await tx.query("UPDATE entries SET today_position = NULL, updated_at = now() WHERE id = $1", [id]);
      await writeTodayOrder(tx, entry.list_id, without(order, id));
    }
    return entry.year;
  });
}

/** Published years, newest first, and which of them have a today view. */
export async function listPublishedYears(db: Db): Promise<{ year: number; today: boolean }[]> {
  return db.query("SELECT year, today_published AS today FROM lists WHERE published ORDER BY year DESC");
}

/** Every year that has a list, newest first; `published` limits it to the public ones. */
export async function listYears(db: Db, { published = false } = {}): Promise<number[]> {
  const rows = await db.query<{ year: number }>(
    `SELECT year FROM lists ${published ? "WHERE published" : ""} ORDER BY year DESC`,
  );
  return rows.map((r) => r.year);
}

/** Every ranked album of every published list: what the "also on the list in"
 * lines and /artists are built from. The scratch year is left out. */
export async function listPublishedAppearances(db: Db, scratchYear: number): Promise<Appearance[]> {
  return db.query<Appearance>(
    `SELECT e.id, l.year, e.artist, e.album,
       CASE WHEN l.unranked_after IS NULL OR e.position <= l.unranked_after THEN e.position END AS position
     FROM entries e JOIN lists l ON l.id = e.list_id
     WHERE l.published AND e.status = 'ranked' AND l.year <> $1
     ORDER BY l.year DESC, e.position`,
    [scratchYear],
  );
}

// ---- Live shows (admin only). Same model as the albums: a ranked list per
// year with positions exactly 1..N, a shortlist and a dismissed pile. The
// year is the year of the show's date.

const SHOW_COLUMNS = `id, setlist_id, to_char(event_date, 'YYYY-MM-DD') AS event_date, year, status, position,
  artist, venue, city, country, festival, stage, setlist_url, rating`;

/** Fields a show imported from setlist.fm gets from there, so only a show added by hand edits them. */
const SETLIST_FIELDS = ["artist", "event_date", "venue", "city", "country", "setlist_url"] as const;

/** A year's shows. The shortlist is best rated first, then by date. */
export async function getShowYear(db: Db, year: number): Promise<ShowYear> {
  const rows = await db.query<Show>(
    `SELECT ${SHOW_COLUMNS} FROM shows WHERE year = $1
     ORDER BY position NULLS LAST, rating DESC NULLS LAST, event_date, artist`,
    [year],
  );
  return {
    year,
    ranked: rows.filter((s) => s.status === "ranked"),
    shortlist: rows.filter((s) => s.status === "shortlist"),
    dismissed: rows.filter((s) => s.status === "dismissed"),
  };
}

/** Every year with a show, newest first. */
export async function listShowYears(db: Db): Promise<number[]> {
  const rows = await db.query<{ year: number }>("SELECT DISTINCT year FROM shows ORDER BY year DESC");
  return rows.map((r) => r.year);
}

async function getShow(db: Db, id: number): Promise<Show> {
  const [row] = await db.query<Show>(`SELECT ${SHOW_COLUMNS} FROM shows WHERE id = $1`, [id]);
  if (!row) throw new NotFound(`no show ${id}`);
  return row;
}

async function showOrder(db: Db, year: number): Promise<number[]> {
  const rows = await db.query<{ id: number }>(
    "SELECT id FROM shows WHERE year = $1 AND status = 'ranked' ORDER BY position",
    [year],
  );
  return rows.map((r) => r.id);
}

/** writeOrder for a year's shows: `order` becomes the ranked list, #1 first. */
async function writeShowOrder(db: Db, year: number, order: number[]) {
  if (order.length === 0) return;
  await db.query(
    `UPDATE shows s SET status = 'ranked', position = v.ord, updated_at = now()
     FROM unnest($2::int[]) WITH ORDINALITY AS v(id, ord)
     WHERE s.id = v.id AND s.year = $1`,
    [year, order],
  );
}

/** Brings in the shows attended on setlist.fm. New ones land on their
 * year's shortlist. Ones already here get setlist.fm's artist, date, venue,
 * city, country and link again; status, rank, festival, stage and rating
 * are never touched, so re-importing is always safe. A ranked show whose date moved to another
 * year goes to that year's shortlist, and the old year closes the gap.
 * Shows no longer attended on setlist.fm stay. */
export async function importShows(db: Db, imported: ImportedShow[]) {
  const seen = new Set<string>();
  const shows = imported.filter((s) => !seen.has(s.setlist_id) && seen.add(s.setlist_id));
  const rows = JSON.stringify(shows);
  return db.tx(async (tx) => {
    const moved = await tx.query<{ year: number }>(
      `UPDATE shows s SET status = 'shortlist', position = NULL, updated_at = now()
       FROM jsonb_to_recordset($1::jsonb) AS i(setlist_id text, event_date date)
       WHERE s.setlist_id = i.setlist_id AND s.status = 'ranked'
         AND extract(year FROM i.event_date)::integer <> s.year
       RETURNING s.year`,
      [rows],
    );
    for (const year of new Set(moved.map((r) => r.year))) await writeShowOrder(tx, year, await showOrder(tx, year));
    const upserted = await tx.query<{ inserted: boolean; year: number }>(
      `INSERT INTO shows (setlist_id, artist, event_date, venue, city, country, setlist_url)
       SELECT setlist_id, artist, event_date, venue, city, country, setlist_url
       FROM jsonb_to_recordset($1::jsonb) AS i(setlist_id text, artist text, event_date date, venue text,
         city text, country text, setlist_url text)
       ON CONFLICT (setlist_id) DO UPDATE
         SET artist = EXCLUDED.artist, event_date = EXCLUDED.event_date, venue = EXCLUDED.venue,
             city = EXCLUDED.city, country = EXCLUDED.country, setlist_url = EXCLUDED.setlist_url,
             updated_at = now()
       RETURNING (xmax = 0) AS inserted, year`,
      [rows],
    );
    const created = upserted.filter((r) => r.inserted).length;
    const years = [...new Set(upserted.map((r) => r.year))].sort((a, b) => a - b);
    return { created, updated: upserted.length - created, years };
  });
}

export type NewShow = Omit<Show, "id" | "setlist_id" | "year" | "status" | "position" | "rating">;

/** Adds a show that isn't on setlist.fm to its year's shortlist. */
export async function addShow(db: Db, show: NewShow): Promise<Show> {
  const [{ id }] = await db.query<{ id: number }>(
    `INSERT INTO shows (artist, event_date, venue, city, country, festival, stage, setlist_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [show.artist, show.event_date, show.venue, show.city, show.country, show.festival, show.stage, show.setlist_url],
  );
  return getShow(db, id);
}

/** Changes a show's rating, festival or stage (and, on a show added by
 * hand, the rest). A ranked show whose new date is in another year goes to
 * that year's shortlist. Returns the show as it is now. */
export async function updateShow(db: Db, id: number, patch: Partial<NewShow & { rating: number | null }>) {
  return db.tx(async (tx) => {
    const show = await getShow(tx, id);
    if (show.setlist_id && SETLIST_FIELDS.some((f) => patch[f] !== undefined && patch[f] !== show[f])) {
      throw new Invalid(`${SETLIST_FIELDS.join(", ")} come from setlist.fm: correct them there and import again`);
    }
    const next = { ...show, ...patch };
    const leavesYear = Number(next.event_date.slice(0, 4)) !== show.year && show.status === "ranked";
    await tx.query(
      `UPDATE shows SET artist = $2, event_date = $3, venue = $4, city = $5, country = $6, festival = $7,
         stage = $8, setlist_url = $9, rating = $10, updated_at = now(),
         status = CASE WHEN $11 THEN 'shortlist' ELSE status END,
         position = CASE WHEN $11 THEN NULL ELSE position END
       WHERE id = $1`,
      [
        id, next.artist, next.event_date, next.venue, next.city, next.country, next.festival,
        next.stage, next.setlist_url, next.rating, leavesYear,
      ],
    );
    if (leavesYear) await writeShowOrder(tx, show.year, without(await showOrder(tx, show.year), id));
    return getShow(tx, id);
  });
}

/** Puts a show at a rank in its year (shifting the others), back on the
 * shortlist, or dismissed. Returns its year. */
export async function placeShow(db: Db, id: number, place: number | "shortlist" | "dismissed") {
  return db.tx(async (tx) => {
    const show = await getShow(tx, id);
    const order = await showOrder(tx, show.year);
    if (typeof place === "number") {
      await writeShowOrder(tx, show.year, placeAt(order, id, place));
    } else {
      await tx.query("UPDATE shows SET status = $2, position = NULL, updated_at = now() WHERE id = $1", [id, place]);
      await writeShowOrder(tx, show.year, without(order, id));
    }
    return show.year;
  });
}

/** Drag-and-drop: `ids` must be exactly the year's ranked shows, in the new order. */
export async function reorderShows(db: Db, year: number, ids: number[]) {
  return db.tx(async (tx) => {
    const problem = checkPermutation(await showOrder(tx, year), ids);
    if (problem) throw new Invalid(problem);
    await writeShowOrder(tx, year, ids);
  });
}

/** Sets one festival on several shows (a festival's sets, found by city and
 * date in the admin). All or nothing: an unknown id changes no show. */
export async function setShowsFestival(db: Db, ids: number[], festival: string) {
  const unique = [...new Set(ids)];
  return db.tx(async (tx) => {
    const found = await tx.query<{ id: number }>("SELECT id FROM shows WHERE id = ANY($1::int[]) FOR UPDATE", [unique]);
    if (found.length !== unique.length) {
      const have = new Set(found.map((r) => r.id));
      throw new NotFound(`no show ${unique.find((id) => !have.has(id))}`);
    }
    await tx.query("UPDATE shows SET festival = $2, updated_at = now() WHERE id = ANY($1::int[])", [unique, festival]);
    return unique.length;
  });
}
