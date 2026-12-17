// The setlist.fm API (https://api.setlist.fm/docs/1.0/): the shows you marked
// as attended. Needs an API key (setlist.fm → Settings → API). It has no
// field for your own notes on a show or for festival stages, so ratings and
// stages are set in the admin.

const API = "https://api.setlist.fm/rest/1.0";
/** A standard key allows 2 requests a second (and 1440 a day); each page is 20 shows. */
const PAGE_GAP_MS = 600;
/** Pages one call reads: with the gaps and setlist.fm's answers, well inside a 60 s function. */
export const PAGES_PER_BATCH = 8;

/** setlist.fm refused, never answered, or isn't configured. Shown in the admin. */
export class SetlistFmError extends Error {}

type ApiSetlist = {
  id?: string;
  eventDate?: string;
  url?: string;
  artist?: { name?: string };
  venue?: { name?: string; city?: { name?: string; country?: { name?: string } } };
  tour?: { name?: string };
};
type ApiPage = { total?: number; page?: number; itemsPerPage?: number; setlist?: ApiSetlist[] };

/** One attended setlist, as the shows table stores it. */
export type ImportedShow = {
  setlist_id: string;
  artist: string;
  event_date: string;
  venue: string;
  city: string;
  country: string;
  festival: string;
  setlist_url: string;
};

/** setlist.fm's "24-10-2026" as "2026-10-24", or null when it isn't a real day. */
export function isoDate(eventDate: string): string | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(eventDate);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso) ? iso : null;
}

/** The festival a setlist was part of, as far as the API tells: setlist.fm
 * shows the festival where it would show the tour, and the API only has the
 * tour, so a tour named like a festival is taken as one. */
export function festivalFrom(tour: string): string {
  return /festival|\bfest\b/i.test(tour) ? tour.trim() : "";
}

/** A setlist as a show, or null when it lacks an id, an artist or a real date. */
export function toShow(s: ApiSetlist): ImportedShow | null {
  const date = isoDate(s.eventDate ?? "");
  const artist = s.artist?.name?.trim();
  if (!s.id || !artist || !date) return null;
  return {
    setlist_id: s.id,
    artist,
    event_date: date,
    venue: s.venue?.name?.trim() ?? "",
    city: s.venue?.city?.name?.trim() ?? "",
    country: s.venue?.city?.country?.name?.trim() ?? "",
    festival: festivalFrom(s.tour?.name ?? ""),
    setlist_url: s.url?.startsWith("https://") ? s.url : "",
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function getPage(url: string, key: string, fetchFn: typeof fetch, wait: typeof sleep, retried = false): Promise<Response> {
  let res: Response;
  try {
    res = await fetchFn(url, { headers: { "x-api-key": key, Accept: "application/json", "Accept-Language": "en" } });
  } catch (cause) {
    throw new SetlistFmError("setlist.fm did not answer", { cause });
  }
  if (res.status === 429 && !retried) {
    await wait(2000);
    return getPage(url, key, fetchFn, wait, true);
  }
  return res;
}

/** The shows the user (SETLISTFM_USER) marked as attended, newest first,
 * `pages` pages from page `from` on. `next` is the page to go on from, null
 * when there are no more; `total` is how many setlist.fm has in all.
 * `skipped` counts setlists without a full date (setlist.fm allows some). */
export async function fetchAttended({ from = 1, pages = PAGES_PER_BATCH, fetchFn = fetch, wait = sleep } = {}): Promise<{
  shows: ImportedShow[];
  skipped: number;
  next: number | null;
  total: number;
}> {
  const key = process.env.SETLISTFM_API_KEY;
  const user = process.env.SETLISTFM_USER;
  if (!key || !user) throw new SetlistFmError("Set SETLISTFM_API_KEY and SETLISTFM_USER to import from setlist.fm");
  const shows: ImportedShow[] = [];
  let skipped = 0;
  let total = 0;
  for (let page = from; page < from + pages; page++) {
    if (page > from) await wait(PAGE_GAP_MS);
    const res = await getPage(`${API}/user/${encodeURIComponent(user)}/attended?p=${page}`, key, fetchFn, wait);
    // setlist.fm answers 404 for a page past the end, and for a user with nothing attended.
    if (res.status === 404) {
      if (page === 1) throw new SetlistFmError(`setlist.fm has no attended shows for ${user}`);
      return { shows, skipped, next: null, total };
    }
    if (res.status === 401 || res.status === 403) throw new SetlistFmError(`setlist.fm refused the API key (${res.status})`);
    if (res.status === 429) throw new SetlistFmError("setlist.fm's rate limit was hit (429): try again in a minute, or tomorrow if the day's 1440 requests are used up");
    if (!res.ok) throw new SetlistFmError(`setlist.fm ${res.status} on page ${page}`);
    const data: ApiPage = await res.json();
    total = data.total ?? 0;
    const items = data.setlist ?? [];
    for (const s of items) {
      const show = toShow(s);
      if (show) shows.push(show);
      else skipped++;
    }
    if (items.length === 0 || page * (data.itemsPerPage ?? 20) >= total) return { shows, skipped, next: null, total };
  }
  return { shows, skipped, next: from + pages, total };
}
