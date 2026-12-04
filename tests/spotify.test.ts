import { beforeEach, describe, expect, it, vi } from "vitest";
import { albumIdFromLink, getAlbum, resetSpotifyToken, searchAlbums } from "@/lib/spotify";

const ID = "6x7GcRVsLVx6nZ6fLJbVvc";

function fakeFetch(routes: Record<string, unknown>) {
  const calls: string[] = [];
  const fn = vi.fn(async (url: string | URL) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("accounts.spotify.com")) return Response.json({ access_token: "tok", expires_in: 3600 });
    const key = Object.keys(routes).find((k) => u.includes(k));
    if (!key) return new Response("nope", { status: 404 });
    return Response.json(routes[key]);
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

beforeEach(() => {
  resetSpotifyToken();
  vi.stubEnv("SPOTIFY_CLIENT_ID", "id");
  vi.stubEnv("SPOTIFY_CLIENT_SECRET", "secret");
});

const album = {
  id: ID, name: "Getting Killed", album_type: "album", release_date: "2026-09-26", label: "Partisan",
  images: [{ url: "big", width: 640 }, { url: "small", width: 64 }],
  artists: [{ name: "Geese" }], external_urls: { spotify: `https://open.spotify.com/album/${ID}` },
  tracks: { items: [{ id: "t1", name: "Trinidad", track_number: 1, duration_ms: 1 }], next: "https://api.spotify.com/v1/next-page" },
};

describe("albumIdFromLink", () => {
  it("finds album ids in links and URIs", () => {
    expect(albumIdFromLink(`https://open.spotify.com/album/${ID}?si=abc`)).toBe(ID);
    expect(albumIdFromLink(`https://open.spotify.com/intl-pt/album/${ID}`)).toBe(ID);
    expect(albumIdFromLink(`spotify:album:${ID}`)).toBe(ID);
    expect(albumIdFromLink("geese getting killed")).toBeNull();
    expect(albumIdFromLink(`https://open.spotify.com/track/${ID}`)).toBeNull();
  });
});

describe("getAlbum", () => {
  it("returns entry fields with every page of tracks, skipping unplayable ones", async () => {
    const { fn } = fakeFetch({
      [`/albums/${ID}`]: album,
      "next-page": { items: [{ id: "t2", name: "Taxes", track_number: 2, duration_ms: 2 }, { id: null, name: "x", track_number: 3, duration_ms: 1 }], next: null },
    });
    const got = await getAlbum(ID, fn);
    expect(got).toMatchObject({ spotify_album_id: ID, artist: "Geese", album: "Getting Killed", label: "Partisan", cover_url: "big" });
    expect(got.tracks.map((t) => t.id)).toEqual(["t1", "t2"]);
  });
});

describe("searchAlbums", () => {
  it("maps hits with the smallest cover, reusing one token", async () => {
    const { fn, calls } = fakeFetch({ "/search": { albums: { items: [album, null] } } });
    expect(await searchAlbums("geese", 2026, fn)).toEqual([
      { id: ID, name: "Getting Killed", artist: "Geese", release_date: "2026-09-26", album_type: "album", image: "small" },
    ]);
    await searchAlbums("geese", 2026, fn);
    expect(calls.filter((c) => c.includes("accounts.spotify.com"))).toHaveLength(1);
  });
  it("asks for the year and keeps only full albums released in it", async () => {
    const { fn, calls } = fakeFetch({
      "/search": {
        albums: {
          items: [
            { ...album, id: "single", album_type: "single" },
            { ...album, id: "compilation", album_type: "compilation" },
            { ...album, id: "last-year", release_date: "2025-12-31" },
            { ...album, id: "keeper", release_date: "2026" },
          ],
          next: null,
        },
      },
    });
    expect((await searchAlbums("geese", 2026, fn)).map((h) => h.id)).toEqual(["keeper"]);
    const searches = calls.filter((c) => c.includes("/search"));
    expect(searches).toHaveLength(1);
    expect(new URL(searches[0]).searchParams.get("q")).toBe("geese year:2026");
  });

  /** Search pages where only `albumsPerPage` of the 10 results are albums. */
  function pages(albumsPerPage: number) {
    const offsets: number[] = [];
    const fn = (async (url: string) => {
      if (url.includes("accounts.spotify.com")) return Response.json({ access_token: "tok", expires_in: 3600 });
      const offset = Number(new URL(url).searchParams.get("offset"));
      offsets.push(offset);
      const items = Array.from({ length: 10 }, (_, i) => ({
        ...album, id: `${offset + i}`, album_type: i < albumsPerPage ? "album" : "single",
      }));
      return Response.json({ albums: { items, next: "more" } });
    }) as unknown as typeof fetch;
    return { fn, offsets };
  }

  it("pages past singles until it has ten albums", async () => {
    const { fn, offsets } = pages(4);
    expect(await searchAlbums("wednesday", 2026, fn)).toHaveLength(10);
    expect(offsets).toEqual([0, 10, 20]);
  });

  it("gives up after five pages", async () => {
    const { fn, offsets } = pages(1);
    expect(await searchAlbums("wednesday", 2026, fn)).toHaveLength(5);
    expect(offsets).toEqual([0, 10, 20, 30, 40]);
  });

  it("a pasted album link looks that album up directly", async () => {
    const { fn, calls } = fakeFetch({ [`/albums/${ID}`]: album });
    const hits = await searchAlbums(`https://open.spotify.com/album/${ID}`, 2025, fn);
    expect(hits.map((h) => h.id)).toEqual([ID]);
    expect(calls.some((c) => c.includes("/search"))).toBe(false);
  });
  it("says what Spotify answered, and how long to wait", async () => {
    const fn = (async (url: string) =>
      url.includes("accounts.spotify.com")
        ? Response.json({ access_token: "tok", expires_in: 3600 })
        : new Response("slow down", { status: 429, headers: { "retry-after": "30" } })) as unknown as typeof fetch;
    await expect(searchAlbums("x", 2026, fn)).rejects.toThrow("Spotify 429 on the search, retry after 30s");
  });
  it("names a refused token request and an unanswered one", async () => {
    const refused = (async () => new Response("no", { status: 400 })) as unknown as typeof fetch;
    await expect(searchAlbums("x", 2026, refused)).rejects.toThrow("Spotify 400 on the token request");
    const down = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    await expect(searchAlbums("x", 2026, down)).rejects.toThrow("Spotify did not answer the token request");
  });
  it("fails loudly without credentials", async () => {
    vi.stubEnv("SPOTIFY_CLIENT_ID", "");
    await expect(searchAlbums("x", 2026, fakeFetch({}).fn)).rejects.toThrow(/SPOTIFY_CLIENT_ID/);
  });
});
