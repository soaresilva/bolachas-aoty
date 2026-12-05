import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { importSchema } from "@/lib/contract";
import { publicList } from "@/lib/public";
import {
  addEntry,
  getListWithEntries,
  importCandidates,
  Invalid,
  listPublishedYears,
  NotFound,
  placeEntry,
  placeToday,
  reorderToday,
  startToday,
  updateEntry,
  updateList,
} from "@/lib/repo";
import { album, fixtureV2, fixtureV3, testDb } from "./helpers";

let t: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => {
  t = await testDb();
});
afterAll(() => t.close());
beforeEach(() => t.reset());

const get = async () => (await getListWithEntries(t.db, 2021))!;
const original = async () => (await get()).ranked.map((e) => [e.position, e.album]);
const today = async () => (await get()).today.map((e) => [e.today_position, e.album]);

async function seed(count = 3) {
  const ids: number[] = [];
  for (let i = 0; i < count; i++) {
    const e = await addEntry(t.db, 2021, album({ album: `R${i + 1}` }));
    await placeEntry(t.db, e.id, i + 1);
    ids.push(e.id);
  }
  return ids;
}

describe("starting today's list", () => {
  it("copies the original ranking and its numbering cut-off, once", async () => {
    const [a] = await seed();
    await updateList(t.db, 2021, { unranked_after: 2 });
    await addEntry(t.db, 2021, album({ album: "Candidate" }));
    await startToday(t.db, 2021);
    expect(await today()).toEqual([[1, "R1"], [2, "R2"], [3, "R3"]]);
    expect(await get()).toMatchObject({ today_started: true, today_published: false, today_unranked_after: 2 });

    await placeToday(t.db, a, 3);
    await expect(startToday(t.db, 2021)).rejects.toThrow(Invalid);
    expect(await today()).toEqual([[1, "R2"], [2, "R3"], [3, "R1"]]);
  });

  it("needs a list, and everything else needs it started", async () => {
    await expect(startToday(t.db, 2021)).rejects.toThrow(NotFound);
    const [a, b, c] = await seed();
    await expect(placeToday(t.db, a, 1)).rejects.toThrow(Invalid);
    await expect(reorderToday(t.db, 2021, [c, b, a])).rejects.toThrow(Invalid);
    await expect(updateList(t.db, 2021, { today_published: true })).rejects.toThrow(Invalid);
  });
});

describe("re-ranking", () => {
  it("keeps positions at 1..N and never moves the original", async () => {
    const [a, b, c] = await seed();
    await startToday(t.db, 2021);
    await reorderToday(t.db, 2021, [c, a, b]);
    await placeToday(t.db, a, "off");
    expect(await today()).toEqual([[1, "R3"], [2, "R2"]]);
    await placeToday(t.db, a, 99);
    expect(await today()).toEqual([[1, "R3"], [2, "R2"], [3, "R1"]]);
    expect(await original()).toEqual([[1, "R1"], [2, "R2"], [3, "R3"]]);
    await expect(reorderToday(t.db, 2021, [a, b])).rejects.toThrow(Invalid);
    await expect(reorderToday(t.db, 2021, [a, a, b])).rejects.toThrow(Invalid);
  });

  it("is not moved by edits to the original, including dismissing an album", async () => {
    const [a, b] = await seed();
    await startToday(t.db, 2021);
    await placeEntry(t.db, a, "dismissed");
    await placeEntry(t.db, b, "shortlist");
    expect(await original()).toEqual([[1, "R3"]]);
    expect(await today()).toEqual([[1, "R1"], [2, "R2"], [3, "R3"]]);
  });

  it("is not touched by a re-import of the list at the time", async () => {
    const p = importSchema.parse(structuredClone(fixtureV2));
    await importCandidates(t.db, p);
    await startToday(t.db, 2025);
    const [first, second] = (await getListWithEntries(t.db, 2025))!.today;
    await reorderToday(t.db, 2025, [second.id, first.id]);
    await updateEntry(t.db, first.id, { today_note: "grew on me less" });
    await updateList(t.db, 2025, { today_intro: "Years on", today_published: true });
    await importCandidates(t.db, p);
    const list = (await getListWithEntries(t.db, 2025))!;
    expect(list.today.map((e) => e.id)).toEqual([second.id, first.id]);
    expect(list.today[1].today_note).toBe("grew on me less");
    expect(list).toMatchObject({ today_intro: "Years on", today_published: true });
    expect(list.ranked.map((e) => e.id)).toEqual([first.id, second.id]);
  });
});

describe("albums discovered later", () => {
  const found = () => album({ spotify_album_id: "late", album: "Late find" });

  it("stay off the original shortlist and can be placed on today's list", async () => {
    await seed();
    await startToday(t.db, 2021);
    const e = await addEntry(t.db, 2021, found(), { later: true });
    await placeToday(t.db, e.id, 1);
    const list = await get();
    expect(list.shortlist).toEqual([]);
    expect(list.later.map((x) => x.album)).toEqual(["Late find"]);
    expect((await today())[0]).toEqual([1, "Late find"]);
    expect(await original()).toHaveLength(3);
  });

  it("a today add leaves an album that is already there as it was", async () => {
    const dismissed = await addEntry(t.db, 2021, found());
    await placeEntry(t.db, dismissed.id, "dismissed");
    const again = await addEntry(t.db, 2021, found(), { later: true });
    expect(again).toMatchObject({ status: "dismissed", added_later: false });
  });

  it("become part of the original when added, placed or imported there", async () => {
    await addEntry(t.db, 2021, found(), { later: true });
    expect(await addEntry(t.db, 2021, found())).toMatchObject({ status: "shortlist", added_later: false });

    const other = await addEntry(t.db, 2021, album(), { later: true });
    await placeEntry(t.db, other.id, 1);
    expect((await get()).later).toEqual([]);

    const p = importSchema.parse(structuredClone(fixtureV2));
    await addEntry(t.db, 2025, p.candidates[0], { later: true });
    await importCandidates(t.db, p);
    expect((await getListWithEntries(t.db, 2025))!.later).toEqual([]);
  });
});

describe("sorting what only matters today", () => {
  it("marks an album as found later, with or without today's list started", async () => {
    const [ranked] = await seed(1);
    const short = await addEntry(t.db, 2021, album({ album: "Short" }));
    const gone = await addEntry(t.db, 2021, album({ album: "Gone" }));
    await placeEntry(t.db, gone.id, "dismissed");
    await placeToday(t.db, short.id, "later");
    await placeToday(t.db, gone.id, "later");
    const list = await get();
    expect([list.shortlist, list.dismissed]).toEqual([[], []]);
    expect(list.later.map((e) => e.album)).toEqual(["Short"]);
    expect(list.later_dismissed.map((e) => e.album)).toEqual(["Gone"]);
    await expect(placeToday(t.db, ranked, "later")).rejects.toThrow(Invalid);
  });

  it("dismisses a later discovery off today's list and restores it", async () => {
    await seed(2);
    await startToday(t.db, 2021);
    const e = await addEntry(t.db, 2021, album({ album: "Late" }), { later: true });
    await placeToday(t.db, e.id, 1);
    await placeToday(t.db, e.id, "dismissed");
    let list = await get();
    expect(await today()).toEqual([[1, "R1"], [2, "R2"]]);
    expect([list.later, list.dismissed, list.later_dismissed.map((x) => x.album)]).toEqual([[], [], ["Late"]]);
    await placeToday(t.db, e.id, "shortlist");
    list = await get();
    expect([list.later.map((x) => x.album), list.later_dismissed, list.shortlist]).toEqual([["Late"], [], []]);
  });

  it("only dismisses or restores a later discovery", async () => {
    const e = await addEntry(t.db, 2021, album());
    await expect(placeToday(t.db, e.id, "dismissed")).rejects.toThrow(Invalid);
    await expect(placeToday(t.db, e.id, "shortlist")).rejects.toThrow(Invalid);
  });
});

describe("listening history (v3)", () => {
  const v3 = () => importSchema.parse(structuredClone(fixtureV3));

  it("adds new albums as later discoveries, with their last play", async () => {
    await importCandidates(t.db, v3());
    const list = (await getListWithEntries(t.db, 2016))!;
    expect(list.shortlist.map((e) => e.album)).toEqual(["Stage Four"]);
    expect(list.later.map((e) => [e.album, e.scrobbles, e.listens, e.last_played])).toEqual([
      ["Sweet Creep", 40, 20, "2026-11-30T09:00:00Z"],
    ]);
  });

  it("refreshes an album already there without moving it to the other side", async () => {
    const p = v3();
    const ranked = await addEntry(t.db, 2016, p.candidates[0]);
    await placeEntry(t.db, ranked.id, 1);
    const found = await addEntry(t.db, 2016, p.candidates[1], { later: true });
    await placeToday(t.db, found.id, "dismissed");
    p.candidates[0].later = true; // even a stray flag can't take a ranked album off the list at the time
    await importCandidates(t.db, p);
    const list = (await getListWithEntries(t.db, 2016))!;
    expect(list.ranked.map((e) => [e.album, e.scrobbles, e.last_played, e.added_later])).toEqual([
      ["Stage Four", 12, "2025-03-02T21:14:00Z", false],
    ]);
    expect(list.later_dismissed.map((e) => [e.album, e.scrobbles])).toEqual([["Sweet Creep", 40]]);
  });

  it("a null last play keeps the stored one", async () => {
    await importCandidates(t.db, v3());
    const p = v3();
    p.candidates[1].last_played = null;
    p.candidates[1].scrobbles = 41;
    await importCandidates(t.db, p);
    const [e] = (await getListWithEntries(t.db, 2016))!.later;
    expect([e.scrobbles, e.last_played]).toEqual([41, "2026-11-30T09:00:00Z"]);
  });

  it("v1 and v2 payloads can't carry later or last_played", () => {
    for (const version of [1, 2]) {
      const p = { ...structuredClone(fixtureV3), version };
      expect(importSchema.safeParse(p).success).toBe(false);
    }
  });
});

describe("what the public sees", () => {
  it("needs both publish switches for today, and never a candidate", async () => {
    await seed();
    await addEntry(t.db, 2021, album({ album: "Secret candidate" }));
    await addEntry(t.db, 2021, album({ album: "Secret find" }), { later: true });
    await startToday(t.db, 2021);

    await updateList(t.db, 2021, { today_published: true });
    expect(publicList(await get(), "today")).toBeNull();

    await updateList(t.db, 2021, { published: true, today_published: false });
    expect(publicList(await get(), "today")).toBeNull();
    expect(publicList(await get(), "then")).toMatchObject({ today: [], later: [], later_dismissed: [] });
    expect(await listPublishedYears(t.db)).toEqual([{ year: 2021, today: false }]);

    await updateList(t.db, 2021, { today_published: true });
    for (const view of ["then", "today"] as const) {
      expect(JSON.stringify(publicList(await get(), view))).not.toContain("Secret");
    }
    expect(publicList(await get(), "today")!.today).toHaveLength(3);
    expect(await listPublishedYears(t.db)).toEqual([{ year: 2021, today: true }]);
  });
});

describe("upgrading a database that already has lists", () => {
  const sql = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

  it("keeps every row, and applying the schema again keeps today's list", async () => {
    const pg = new PGlite();
    try {
      await pg.exec(sql("./fixtures/schema_v1.sql"));
      await pg.exec(`
        INSERT INTO lists (year, title, published) VALUES (2021, 'Old', true);
        INSERT INTO entries (list_id, status, position, spotify_album_id, artist, album, blurb)
          VALUES (1, 'ranked', 1, 'a', 'A', 'One', 'text'), (1, 'shortlist', NULL, 'b', 'B', 'Two', '');
      `);
      const rows = async () => (await pg.query("SELECT * FROM entries ORDER BY id")).rows as Record<string, unknown>[];
      const before = await rows();
      const schema = sql("../db/schema.sql");
      await pg.exec(schema);
      const after = await rows();
      expect(after).toMatchObject(before);
      expect(after.map((r) => [r.today_position, r.today_note, r.added_later])).toEqual([[null, "", false], [null, "", false]]);
      expect((await pg.query("SELECT published, today_published, today_started_at FROM lists")).rows).toEqual([
        { published: true, today_published: false, today_started_at: null },
      ]);

      await pg.exec("UPDATE entries SET today_position = 1 WHERE id = 1");
      await pg.exec(schema);
      expect((await rows())[0].today_position).toBe(1);
      await expect(pg.exec("UPDATE entries SET today_position = 1 WHERE id = 2")).rejects.toThrow(/entries_today_position_unique/);
    } finally {
      await pg.close();
    }
  });
});
