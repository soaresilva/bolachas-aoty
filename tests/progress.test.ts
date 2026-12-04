import { describe, expect, it } from "vitest";
import { matchesFilter, missingParts, writingProgress } from "@/lib/progress";

const entry = (over: object = {}) => ({
  blurb: "", picks: [] as string[], bandcamp_url: "", spotify_url: "https://open.spotify.com/album/x",
  tracks: [{ id: "t1", name: "One", track_number: 1, duration_ms: 1 }], ...over,
});
const counts = (entries: ReturnType<typeof entry>[]) => writingProgress(entries).map((c) => [c.done, c.of]);

describe("writingProgress", () => {
  it("counts text, key tracks and Bandcamp pages", () => {
    expect(counts([entry({ blurb: "words", picks: ["t1"] }), entry({ bandcamp_url: "https://a.bandcamp.com/album/b" }), entry({ blurb: " \n " })]))
      .toEqual([[1, 3], [1, 3], [1, 3]]);
  });

  it("ignores a pick that is no longer on the album", () => {
    expect(counts([entry({ picks: ["gone"] })])[1]).toEqual([0, 1]);
  });

  it("treats an album that isn't on Spotify as it can be filled in", () => {
    // No tracklist to pick from, and its main link is the Bandcamp page.
    expect(counts([entry({ tracks: [], spotify_url: "https://a.bandcamp.com/album/b" })])).toEqual([[0, 1], [0, 0], [1, 1]]);
  });
});

describe("the missing filter", () => {
  const done = entry({ blurb: "words", picks: ["t1"], bandcamp_url: "https://a.bandcamp.com/album/b" });
  const noText = entry({ picks: ["t1"], bandcamp_url: "https://a.bandcamp.com/album/b" });

  it("names what an album lacks", () => {
    expect(missingParts(done)).toEqual([]);
    expect(missingParts(entry())).toEqual(["text", "picks", "bandcamp"]);
  });

  it("shows only the albums missing the chosen thing", () => {
    const filters = ["all", "any", "text", "picks"] as const;
    expect(filters.map((f) => matchesFilter(done, f))).toEqual([true, false, false, false]);
    expect(filters.map((f) => matchesFilter(noText, f))).toEqual([true, true, true, false]);
  });

  it("never asks for key tracks from an album without a tracklist", () => {
    expect(matchesFilter(entry({ tracks: [] }), "picks")).toBe(false);
  });
});
