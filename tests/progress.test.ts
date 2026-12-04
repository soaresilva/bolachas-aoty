import { describe, expect, it } from "vitest";
import { writingProgress } from "@/lib/progress";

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
