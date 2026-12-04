import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { albumHref, otherYears, returningArtists } from "@/lib/artists";
import { FEATURED_YEAR, homeYear } from "@/lib/config";
import { coverSrcSet, jumpLinks } from "@/lib/layout";
import { addEntry, listPublishedAppearances, placeEntry, updateList } from "@/lib/repo";
import type { Appearance } from "@/lib/types";
import { album, testDb } from "./helpers";

const on = (id: number, year: number, artist: string, position: number | null = 1): Appearance => ({
  id, year, artist, album: `Album ${id}`, position,
});

describe("artists across years", () => {
  const all = [on(1, 2025, "The Beths"), on(2, 2021, "Beths", 7), on(3, 2021, "Wednesday"), on(4, 2021, "Wednesday", 2),
    on(5, 2020, "Björk"), on(6, 2022, "Bjork"), on(7, 2024, "Bjork"), on(8, 2020, "Various Artists"), on(9, 2021, "Various Artists")];

  it("finds an artist's other years, oldest first, ignoring accents and a leading The", () => {
    expect(otherYears(all, 2025)("The Beths").map((a) => a.id)).toEqual([2]);
    expect(otherYears(all, 2022)("Björk").map((a) => a.year)).toEqual([2020, 2024]);
    expect(otherYears(all, 2021)("Wednesday")).toEqual([]);
  });

  it("lists artists on two or more years, most years first", () => {
    // Two albums in one year don't count, nor do compilations.
    expect(returningArtists(all).map((a) => [a.artist, a.years])).toEqual([["Bjork", 3], ["The Beths", 2]]);
  });

  it("links to the album on its year's page", () => {
    expect(albumHref({ year: 2021, id: 42 })).toBe("/2021#album-42");
  });
});

describe("listPublishedAppearances", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  beforeAll(async () => { t = await testDb(); });
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  it("gives only ranked albums of published lists, without hidden numbers", async () => {
    const add = async (year: number, place?: number) => {
      const e = await addEntry(t.db, year, album());
      if (place) await placeEntry(t.db, e.id, place);
      return e.id;
    };
    const first = await add(2021, 1);
    const second = await add(2021, 2);
    await add(2021); // shortlisted
    await add(2022, 1); // never published
    await add(2099, 1); // scratch
    await updateList(t.db, 2021, { published: true, unranked_after: 1 });
    await updateList(t.db, 2099, { published: true });
    expect((await listPublishedAppearances(t.db, 2099)).map((a) => [a.id, a.year, a.position])).toEqual(
      expect.arrayContaining([[first, 2021, 1], [second, 2021, null]]),
    );
    expect(await listPublishedAppearances(t.db, 2099)).toHaveLength(2);
  });
});

describe("front door", () => {
  it("is the newest published year, never the scratch one", () => {
    expect(homeYear([{ year: 2099 }, { year: 2025 }, { year: 2024 }])).toBe(2025);
    expect(homeYear([])).toBe(FEATURED_YEAR);
  });
});

describe("covers and jump links", () => {
  it("offers Spotify's 300px size and leaves other covers alone", () => {
    expect(coverSrcSet("https://i.scdn.co/image/ab67616d0000b273abc123")).toBe(
      "https://i.scdn.co/image/ab67616d00001e02abc123 300w, https://i.scdn.co/image/ab67616d0000b273abc123 640w",
    );
    expect(coverSrcSet("https://f4.bcbits.com/img/a1_10.jpg")).toBeUndefined();
  });

  it("splits a long list into blocks, plus the unnumbered section", () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));
    expect(jumpLinks(ids(60), 0)).toEqual([{ label: "1–25", target: 1 }, { label: "26–50", target: 26 }, { label: "51–60", target: 51 }]);
    expect(jumpLinks(ids(51), 0).at(-1)).toEqual({ label: "51", target: 51 });
    expect(jumpLinks(ids(20), 80)).toEqual([{ label: "1–20", target: 1 }, { label: "A–Z", target: null }]);
    expect(jumpLinks(ids(25), 0)).toEqual([]);
  });
});
