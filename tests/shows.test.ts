import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PATCH as patchShowRoute } from "@/app/api/admin/shows/[id]/route";
import { POST as placeShowRoute } from "@/app/api/admin/shows/[id]/place/route";
import { POST as importRoute } from "@/app/api/admin/shows/import/route";
import { POST as festivalRoute } from "@/app/api/admin/shows/festival/route";
import { POST as addShowRoute } from "@/app/api/admin/shows/route";
import { POST as orderRoute } from "@/app/api/admin/shows/years/[year]/order/route";
import { GET as getYearRoute } from "@/app/api/admin/shows/years/[year]/route";
import { SESSION_COOKIE, createSession } from "@/lib/auth";
import { setDb } from "@/lib/db";
import { addShow, getShowYear, importShows, listShowYears, placeShow, reorderShows, setShowsFestival, updateShow } from "@/lib/repo";
import { byDay, festivalDay, festivalNames, festivalNeighbours } from "@/lib/shows";
import { type ImportedShow, fetchAttended, isoDate, toShow } from "@/lib/setlistfm";
import { showDateParts, showPlace } from "@/lib/text";
import { testDb } from "./helpers";

let t: Awaited<ReturnType<typeof testDb>>;
let cookie: string;

beforeAll(async () => {
  vi.stubEnv("SESSION_SECRET", "s".repeat(32));
  vi.stubEnv("AOTY_IMPORT_TOKEN", "tok");
  t = await testDb();
  setDb(t.db);
  cookie = `${SESSION_COOKIE}=${await createSession()}`;
});
afterAll(async () => {
  setDb(null);
  vi.unstubAllEnvs();
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});

let n = 0;
function show(over: Partial<ImportedShow> = {}): ImportedShow {
  n++;
  return {
    setlist_id: `sl${n}`,
    artist: `Artist ${n}`,
    event_date: "2026-10-24",
    venue: "TivoliVredenburg",
    city: "Utrecht",
    country: "Netherlands",
    setlist_url: `https://www.setlist.fm/setlist/a/2026/x-${n}.html`,
    ...over,
  };
}

const ids = (shows: { id: number }[]) => shows.map((s) => s.id);
const positions = (shows: { position: number | null }[]) => shows.map((s) => s.position);

/** Imports `count` shows of 2026 and ranks them in import order. */
async function ranked(count: number) {
  await importShows(t.db, Array.from({ length: count }, () => show()));
  const { shortlist } = await getShowYear(t.db, 2026);
  for (const [i, s] of shortlist.entries()) await placeShow(t.db, s.id, i + 1);
  return (await getShowYear(t.db, 2026)).ranked;
}

describe("setlist.fm data", () => {
  it("reads its dates, refusing ones that aren't real days", () => {
    expect(isoDate("24-10-2026")).toBe("2026-10-24");
    expect(isoDate("00-00-1999")).toBeNull();
    expect(isoDate("31-02-2026")).toBeNull();
    expect(isoDate("2026-10-24")).toBeNull();
  });

  it("turns a setlist into a show, or null without the essentials", () => {
    const setlist = {
      id: "63de4613",
      eventDate: "24-10-2026",
      url: "https://www.setlist.fm/setlist/omerta/2026/x.html",
      artist: { name: "Omertà" },
      venue: { name: "EKKO", city: { name: "Utrecht", country: { name: "Netherlands" } } },
      tour: { name: "Left of the Dial Festival 2026" },
    };
    expect(toShow(setlist)).toEqual({
      setlist_id: "63de4613", artist: "Omertà", event_date: "2026-10-24", venue: "EKKO", city: "Utrecht",
      country: "Netherlands", setlist_url: setlist.url,
    });
    expect(toShow({ ...setlist, url: "javascript:alert(1)" })?.setlist_url).toBe("");
    expect(toShow({ ...setlist, eventDate: "00-00-2026" })).toBeNull();
    expect(toShow({ ...setlist, artist: {} })).toBeNull();
  });

  it("pages through every attended show, with the key, and stops at the end", async () => {
    vi.stubEnv("SETLISTFM_API_KEY", "key");
    vi.stubEnv("SETLISTFM_USER", "someone");
    const setlist = (i: number) => ({ id: `s${i}`, eventDate: "01-05-2025", artist: { name: `A${i}` } });
    const calls: { url: string; key: string | null }[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push({ url, key: new Headers(init.headers).get("x-api-key") });
      const page = Number(new URL(url).searchParams.get("p"));
      const items = page === 1 ? Array.from({ length: 20 }, (_, i) => setlist(i)) : [setlist(20), { id: "nodate", eventDate: "", artist: { name: "B" } }];
      return Response.json({ total: 22, page, itemsPerPage: 20, setlist: items });
    }) as typeof fetch;
    const waits: number[] = [];
    const result = await fetchAttended({ fetchFn, wait: async (ms) => void waits.push(ms) });
    expect(result.shows).toHaveLength(21);
    expect(result).toMatchObject({ skipped: 1, next: null, total: 22 });
    expect(calls.map((c) => c.url)).toEqual([
      "https://api.setlist.fm/rest/1.0/user/someone/attended?p=1",
      "https://api.setlist.fm/rest/1.0/user/someone/attended?p=2",
    ]);
    expect(calls.every((c) => c.key === "key")).toBe(true);
    expect(waits.every((ms) => ms >= 500)).toBe(true);
  });

  it("reads a batch of pages at a time, saying where to go on", async () => {
    vi.stubEnv("SETLISTFM_API_KEY", "key");
    vi.stubEnv("SETLISTFM_USER", "someone");
    const pages: number[] = [];
    const fetchFn = (async (url: string) => {
      const page = Number(new URL(url).searchParams.get("p"));
      pages.push(page);
      if (page > 5) return new Response("", { status: 404 });
      return Response.json({ total: 100, page, itemsPerPage: 20, setlist: [{ id: `s${page}`, eventDate: "01-05-2025", artist: { name: "A" } }] });
    }) as typeof fetch;
    const first = await fetchAttended({ pages: 3, fetchFn, wait: async () => {} });
    expect(first).toMatchObject({ next: 4, total: 100 });
    expect(first.shows).toHaveLength(3);
    const rest = await fetchAttended({ from: 4, pages: 3, fetchFn, wait: async () => {} });
    expect(rest).toMatchObject({ next: null });
    expect(pages).toEqual([1, 2, 3, 4, 5]);
    // A page past the end (setlist.fm's 404) ends the import instead of failing it.
    expect(await fetchAttended({ from: 6, fetchFn, wait: async () => {} })).toMatchObject({ shows: [], next: null });
  });

  it("retries once on the rate limit, then names it", async () => {
    vi.stubEnv("SETLISTFM_API_KEY", "key");
    vi.stubEnv("SETLISTFM_USER", "someone");
    let calls = 0;
    const fetchFn = (async () => {
      calls++;
      return new Response("", { status: 429 });
    }) as typeof fetch;
    await expect(fetchAttended({ fetchFn, wait: async () => {} })).rejects.toThrow(/rate limit/);
    expect(calls).toBe(2);
  });
});

describe("importing shows", () => {
  it("puts each show in the year of its date, on the shortlist", async () => {
    const result = await importShows(t.db, [show({ event_date: "2025-03-01" }), show(), show()]);
    expect(result).toEqual({ created: 3, updated: 0, years: [2025, 2026] });
    expect(await listShowYears(t.db)).toEqual([2026, 2025]);
    const y2026 = await getShowYear(t.db, 2026);
    expect(y2026.shortlist).toHaveLength(2);
    expect(y2026.ranked).toHaveLength(0);
    expect(y2026.shortlist[0]).toMatchObject({ event_date: "2026-10-24", year: 2026, rating: null, status: "shortlist" });
  });

  it("a re-import refreshes setlist.fm's fields and keeps every edit", async () => {
    const a = show();
    const b = show();
    await importShows(t.db, [a, b]);
    const [first] = (await getShowYear(t.db, 2026)).shortlist;
    await placeShow(t.db, first.id, 1);
    await updateShow(t.db, first.id, { rating: 7, stage: "Ronda", festival: "Left of the Dial" });
    const other = (await getShowYear(t.db, 2026)).shortlist[0];
    await placeShow(t.db, other.id, "dismissed");

    const result = await importShows(t.db, [
      { ...a, venue: "Ronda" },
      b,
    ]);
    expect(result).toMatchObject({ created: 0, updated: 2 });
    const year = await getShowYear(t.db, 2026);
    expect(year.ranked[0]).toMatchObject({ id: first.id, position: 1, rating: 7, stage: "Ronda", festival: "Left of the Dial", venue: "Ronda" });
    expect(year.dismissed[0]).toMatchObject({ id: other.id });
  });

  it("the same setlist twice in one import counts once", async () => {
    const a = show();
    expect(await importShows(t.db, [a, a])).toMatchObject({ created: 1 });
  });

  it("a ranked show whose date moved year goes to the new year's shortlist, closing the gap", async () => {
    const [s1, s2, s3] = await ranked(3);
    const moved = await t.db.query<{ setlist_id: string }>("SELECT setlist_id FROM shows WHERE id = $1", [s2.id]);
    await importShows(t.db, [{ ...show(), setlist_id: moved[0].setlist_id, event_date: "2025-12-31" }]);
    const y2026 = await getShowYear(t.db, 2026);
    expect(ids(y2026.ranked)).toEqual([s1.id, s3.id]);
    expect(positions(y2026.ranked)).toEqual([1, 2]);
    expect((await getShowYear(t.db, 2025)).shortlist.map((s) => s.id)).toEqual([s2.id]);
  });
});

describe("ranking shows", () => {
  it("placing and reordering keep positions 1..N within the year", async () => {
    const [a, b, c] = await ranked(3);
    await importShows(t.db, [show({ event_date: "2025-06-01" })]);
    const [old] = (await getShowYear(t.db, 2025)).shortlist;
    await placeShow(t.db, old.id, 1);

    await placeShow(t.db, c.id, 1);
    expect(ids((await getShowYear(t.db, 2026)).ranked)).toEqual([c.id, a.id, b.id]);
    await placeShow(t.db, a.id, "shortlist");
    let year = await getShowYear(t.db, 2026);
    expect(ids(year.ranked)).toEqual([c.id, b.id]);
    expect(positions(year.ranked)).toEqual([1, 2]);

    await reorderShows(t.db, 2026, [b.id, c.id]);
    year = await getShowYear(t.db, 2026);
    expect(ids(year.ranked)).toEqual([b.id, c.id]);
    // The other year is its own list.
    expect(positions((await getShowYear(t.db, 2025)).ranked)).toEqual([1]);
  });

  it("refuses an order that isn't exactly the year's ranked shows", async () => {
    const [a, b] = await ranked(2);
    await expect(reorderShows(t.db, 2026, [a.id])).rejects.toThrow(/reload/);
    await expect(reorderShows(t.db, 2026, [a.id, a.id])).rejects.toThrow(/duplicate/);
    await expect(reorderShows(t.db, 2025, [a.id, b.id])).rejects.toThrow();
  });

  it("the shortlist is best rated first, then by date", async () => {
    await importShows(t.db, [show({ event_date: "2026-01-01" }), show({ event_date: "2026-02-01" }), show({ event_date: "2026-03-01" })]);
    const [jan, , mar] = (await getShowYear(t.db, 2026)).shortlist;
    await updateShow(t.db, mar.id, { rating: 9 });
    await updateShow(t.db, jan.id, { rating: 4 });
    expect((await getShowYear(t.db, 2026)).shortlist.map((s) => s.event_date)).toEqual(["2026-03-01", "2026-01-01", "2026-02-01"]);
  });
});

describe("editing shows", () => {
  it("rates, clears a rating, and refuses out-of-range ones in the schema", async () => {
    await importShows(t.db, [show()]);
    const [s] = (await getShowYear(t.db, 2026)).shortlist;
    expect(await updateShow(t.db, s.id, { rating: 0 })).toMatchObject({ rating: 0 });
    expect(await updateShow(t.db, s.id, { rating: null })).toMatchObject({ rating: null });
    await expect(t.db.query("UPDATE shows SET rating = 11")).rejects.toThrow();
  });

  it("keeps setlist.fm's fields on an imported show", async () => {
    await importShows(t.db, [show()]);
    const [s] = (await getShowYear(t.db, 2026)).shortlist;
    await expect(updateShow(t.db, s.id, { venue: "Elsewhere" })).rejects.toThrow(/setlist\.fm/);
    // Sending the same value back is not a change.
    expect(await updateShow(t.db, s.id, { venue: s.venue, stage: "Main" })).toMatchObject({ stage: "Main" });
  });

  it("a show added by hand edits everything, and a new year's date moves it there", async () => {
    const [a] = await ranked(1);
    const added = await addShow(t.db, {
      artist: "Small Band", event_date: "2026-04-04", venue: "Café", city: "Gent", country: "Belgium",
      festival: "", stage: "", setlist_url: "",
    });
    expect(added).toMatchObject({ setlist_id: null, year: 2026, status: "shortlist" });
    await placeShow(t.db, added.id, 1);
    const moved = await updateShow(t.db, added.id, { event_date: "2024-04-04", venue: "Bar" });
    expect(moved).toMatchObject({ year: 2024, status: "shortlist", position: null, venue: "Bar" });
    const y2026 = await getShowYear(t.db, 2026);
    expect(ids(y2026.ranked)).toEqual([a.id]);
    expect(positions(y2026.ranked)).toEqual([1]);
  });
});

describe("show routes", () => {
  const year = { params: Promise.resolve({ year: "2026" }) };
  const id = (n: number) => ({ params: Promise.resolve({ id: String(n) }) });
  const req = (body?: unknown, headers: Record<string, string> = { cookie }) =>
    new Request("http://test/api", {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it("401 without a session, the import token included", async () => {
    for (const headers of [{ cookie: "" }, { authorization: "Bearer tok" }] as Record<string, string>[]) {
      expect((await getYearRoute(req(undefined, headers), year)).status).toBe(401);
      expect((await orderRoute(req({ ids: [] }, headers), year)).status).toBe(401);
      expect((await addShowRoute(req({ artist: "x", event_date: "2026-01-01" }, headers), {})).status).toBe(401);
      expect((await importRoute(req({}, headers), {})).status).toBe(401);
      expect((await patchShowRoute(req({ rating: 5 }, headers), id(1))).status).toBe(401);
      expect((await placeShowRoute(req({ place: 1 }, headers), id(1))).status).toBe(401);
      expect((await festivalRoute(req({ ids: [1], festival: "x" }, headers), {})).status).toBe(401);
    }
  });

  it("add, place, rate, reorder and read a year", async () => {
    const add = async (artist: string) => (await (await addShowRoute(req({ artist, event_date: "2026-05-05", venue: "Paradiso" }), {})).json()).id;
    const a = await add("A");
    const b = await add("B");
    expect((await placeShowRoute(req({ place: 1 }), id(a))).status).toBe(200);
    expect((await placeShowRoute(req({ place: 2 }), id(b))).status).toBe(200);
    expect((await orderRoute(req({ ids: [b, a] }), year)).status).toBe(200);
    const rated = await patchShowRoute(req({ rating: 8, festival: "Pitch" }), id(a));
    expect(await rated.json()).toMatchObject({ rating: 8, festival: "Pitch" });
    const data = await (await getYearRoute(req(), year)).json();
    expect(ids(data.ranked)).toEqual([b, a]);
  });

  it("400 for bad input, 404 for unknown shows", async () => {
    const { id: a } = await (await addShowRoute(req({ artist: "A", event_date: "2026-05-05" }), {})).json();
    expect((await addShowRoute(req({ artist: "", event_date: "2026-05-05" }), {})).status).toBe(400);
    expect((await addShowRoute(req({ artist: "A", event_date: "2026-02-30" }), {})).status).toBe(400);
    expect((await addShowRoute(req({ artist: "A", event_date: "2026-05-05", setlist_url: "http://x.y" }), {})).status).toBe(400);
    expect((await patchShowRoute(req({ rating: 11 }), id(a))).status).toBe(400);
    expect((await patchShowRoute(req({ rating: 7.5 }), id(a))).status).toBe(400);
    expect((await patchShowRoute(req({ blurb: "x" }), id(a))).status).toBe(400);
    expect((await orderRoute(req({ ids: [a, a] }), year)).status).toBe(400);
    expect((await placeShowRoute(req({ place: 1 }), id(9999))).status).toBe(404);
  });

  it("an import without a key says what to set (502)", async () => {
    vi.stubEnv("SETLISTFM_API_KEY", "");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const res = await importRoute(req({}), {});
      expect(res.status).toBe(502);
      expect((await res.json()).error).toMatch(/SETLISTFM_API_KEY/);
    } finally {
      log.mockRestore();
    }
  });
});

describe("show display", () => {
  it("splits the date and joins the place", () => {
    expect(showDateParts("2026-10-04")).toEqual({ month: "Oct", day: "4", year: "2026" });
    expect(showPlace({ venue: "EKKO", city: "", country: "Netherlands" })).toBe("EKKO · Netherlands");
  });
});

describe("festivals", () => {
  const at = (id: number, city: string, event_date: string, artist = `A${id}`, festival = "") => ({ id, city, event_date, artist, festival });

  it("finds the other shows in the city within a few days, by date", () => {
    const show = at(1, "Utrecht", "2026-11-06");
    const all = [
      show,
      at(2, "utrecht ", "2026-11-08", "B"),
      at(3, "Utrecht", "2026-11-05", "Z"),
      at(4, "Utrecht", "2026-11-05", "A"),
      at(5, "Rotterdam", "2026-11-06"),
      at(6, "Utrecht", "2026-11-11"),
      at(7, "Utrecht", "2026-11-02"),
    ];
    expect(festivalNeighbours(show, all).map((s) => s.id)).toEqual([7, 4, 3, 2]);
    expect(festivalNeighbours(show, all, 1).map((s) => s.id)).toEqual([4, 3]);
    expect(festivalNeighbours(at(8, " ", "2026-11-06"), [...all, at(9, "", "2026-11-06")])).toEqual([]);
    // Across a month end too.
    expect(festivalNeighbours(at(10, "Gent", "2026-07-31"), [at(11, "Gent", "2026-08-02")]).map((s) => s.id)).toEqual([11]);
  });

  it("groups by day, names a day, and lists the names in use", () => {
    expect(byDay([at(1, "U", "2026-11-05"), at(2, "U", "2026-11-05"), at(3, "U", "2026-11-06")]).map(([d, s]) => [d, s.length])).toEqual([
      ["2026-11-05", 2],
      ["2026-11-06", 1],
    ]);
    expect(festivalDay("2026-11-06")).toBe("Fri 6 Nov");
    expect(festivalNames([{ festival: "Le Guess Who? 2026" }, { festival: "" }, { festival: "Left of the Dial 2026" }, { festival: "Le Guess Who? 2026" }])).toEqual([
      "Le Guess Who? 2026",
      "Left of the Dial 2026",
    ]);
  });

  it("sets one festival on several shows, or on none if one is unknown", async () => {
    await importShows(t.db, [show(), show(), show()]);
    const [a, b, c] = (await getShowYear(t.db, 2026)).shortlist;
    await updateShow(t.db, c.id, { festival: "Other" });
    expect(await setShowsFestival(t.db, [a.id, b.id, a.id], "Le Guess Who? 2026")).toBe(2);
    await expect(setShowsFestival(t.db, [c.id, 9999], "Nope")).rejects.toThrow(/9999/);
    const festivals = Object.fromEntries((await getShowYear(t.db, 2026)).shortlist.map((s) => [s.id, s.festival]));
    expect(festivals).toEqual({ [a.id]: "Le Guess Who? 2026", [b.id]: "Le Guess Who? 2026", [c.id]: "Other" });
    // A re-import leaves festivals alone.
    await importShows(t.db, (await t.db.query<ImportedShow>(
      "SELECT setlist_id, artist, to_char(event_date, 'YYYY-MM-DD') AS event_date, venue, city, country, setlist_url FROM shows",
    )));
    expect((await getShowYear(t.db, 2026)).shortlist.filter((s) => s.festival).length).toBe(3);
  });

  it("the route sets it, trims it, and refuses bad input", async () => {
    const req = (body: unknown) =>
      new Request("http://test/api", { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(body) });
    const { id } = await addShow(t.db, { artist: "A", event_date: "2026-05-05", venue: "", city: "", country: "", festival: "", stage: "", setlist_url: "" });
    const res = await festivalRoute(req({ ids: [id], festival: "  Pitch 2026 " }), {});
    expect(await res.json()).toEqual({ updated: 1 });
    expect((await getShowYear(t.db, 2026)).shortlist[0].festival).toBe("Pitch 2026");
    expect((await festivalRoute(req({ ids: [], festival: "x" }), {})).status).toBe(400);
    expect((await festivalRoute(req({ ids: [id] }), {})).status).toBe(400);
    expect((await festivalRoute(req({ ids: [9999], festival: "x" }), {})).status).toBe(404);
  });
});
