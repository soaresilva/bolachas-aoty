import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AlbumList } from "@/components/AlbumList";
import { renderWordPressHtml } from "@/lib/export";
import { paragraphs, pickedTracks, titleLink } from "@/lib/text";
import type { Entry, ListWithEntries } from "@/lib/types";

const entry = (over: Partial<Entry>): Entry => ({
  id: 1, status: "ranked", position: 1, spotify_album_id: "a", artist: "Geese", album: "Getting Killed",
  label: "Partisan", release_date: "2026-09-26", cover_url: "https://i.scdn.co/image/x",
  spotify_url: "https://open.spotify.com/album/a", bandcamp_url: "",
  tracks: [{ id: "t1", name: "Taxes", track_number: 1, duration_ms: 1 }, { id: "t2", name: "Trinidad", track_number: 2, duration_ms: 1 }],
  picks: [], blurb: "", scrobbles: null, listens: null,
  today_position: null, today_note: "", added_later: false, last_played: null, ...over,
});

const list = (ranked: Entry[], intro = "", links: ListWithEntries["links"] = [], unranked_after: number | null = null): ListWithEntries => ({
  id: 1, year: 2026, title: "Favorite albums of 2026", intro, published: true, links, unranked_after, ranked, shortlist: [], dismissed: [],
  today_started: false, today_published: false, today_intro: "", today_links: [], today_unranked_after: null, today: [], later: [], later_dismissed: [],
});

describe("paragraphs", () => {
  it("splits on blank lines and keeps single line breaks", () => {
    expect(paragraphs("a\nb\n\n\n  c  \r\n\r\nd")).toEqual([["a", "b"], ["c"], ["d"]]);
    expect(paragraphs("   \n\n ")).toEqual([]);
  });
});

describe("pickedTracks", () => {
  it("keeps pick order and skips tracks no longer on the album", () => {
    expect(pickedTracks(entry({}).tracks, ["t2", "gone", "t1"]).map((t) => t.name)).toEqual(["Trinidad", "Taxes"]);
  });
});

describe("renderWordPressHtml", () => {
  it("renders each ranked entry in order with position, names, label, picks and text", () => {
    const html = renderWordPressHtml(
      list(
        [entry({ blurb: "One.\n\nTwo", picks: ["t2"] }), entry({ id: 2, position: 2, artist: "Ratboys", album: "Singin'", label: "" })],
        "Intro here.",
      ),
    );
    expect(html.indexOf("Geese")).toBeLessThan(html.indexOf("Ratboys"));
    expect(html).toContain("<p>Intro here.</p>");
    expect(html).toContain(">1</p>");
    expect(html).toContain(`<em><a href="https://open.spotify.com/album/a">Getting Killed</a></em>`);
    expect(html).toContain("Partisan");
    expect(html).toContain('Key tracks: <a href="https://open.spotify.com/track/t2">Trinidad</a>');
    expect(html).toContain("<p>One.</p>\n<p>Two</p>");
    expect(html.match(/Key tracks/g)).toHaveLength(1);
  });

  it("escapes everything typed in the admin", () => {
    const html = renderWordPressHtml(list([entry({ artist: "<script>x</script>", blurb: 'a "b" & <i>c</i>' })]));
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("a &quot;b&quot; &amp; &lt;i&gt;c&lt;/i&gt;");
  });
});

describe("export links", () => {
  it("puts the list's links under the intro, escaped", () => {
    const html = renderWordPressHtml(list([entry({})], "Intro.", [
      { label: "Top 50 & more", url: "https://open.spotify.com/playlist/p1" },
      { label: "Now Playing", url: "https://open.spotify.com/playlist/p2" },
    ]));
    expect(html).toContain('<p><a href="https://open.spotify.com/playlist/p1">Top 50 &amp; more</a> · <a href="https://open.spotify.com/playlist/p2">Now Playing</a></p>');
    expect(html.indexOf("Intro.")).toBeLessThan(html.indexOf("Top 50"));
  });
});

describe("export with an unnumbered tail", () => {
  it("numbers the first N and lists the rest alphabetically without a number", () => {
    const html = renderWordPressHtml(
      list(
        [
          entry({ id: 1, position: 1, artist: "Zed" }),
          entry({ id: 2, position: 2, artist: "The Beths" }),
          entry({ id: 3, position: 3, artist: "Adeline Hotel" }),
        ],
        "", [], 1,
      ),
    );
    expect(html.indexOf("Zed")).toBeLessThan(html.indexOf("Adeline Hotel"));
    expect(html.indexOf("Adeline Hotel")).toBeLessThan(html.indexOf("The Beths"));
    expect(html.match(/font-size:2\.5em/g)).toHaveLength(1);
  });
});

describe("album title link", () => {
  const url = "https://geese.bandcamp.com/album/getting-killed";
  const spotify = "https://open.spotify.com/album/a";

  it("is the Bandcamp page, else the Spotify or Bandcamp main link, else none", () => {
    expect(titleLink(entry({ bandcamp_url: url }))).toBe(url);
    expect(titleLink(entry({ spotify_url: url }))).toBe(url);
    expect(titleLink(entry({}))).toBe(spotify);
    expect(titleLink(entry({ spotify_url: "https://www.deezer.com/album/1" }))).toBeNull();
    expect(titleLink(entry({ spotify_url: "" }))).toBeNull();
  });

  it("links the title in the WordPress export, escaped, with Spotify in the same tab", () => {
    const html = renderWordPressHtml(list([
      entry({ bandcamp_url: `${url}?a=1&b="2"` }),
      entry({ id: 2, position: 2, album: "Bleeds" }),
      entry({ id: 3, position: 3, album: "Elsewhere", spotify_url: "https://www.deezer.com/album/1" }),
    ]));
    expect(html).toContain(`<em><a href="${url}?a=1&amp;b=&quot;2&quot;" target="_blank" rel="noopener">Getting Killed</a></em>`);
    expect(html).toContain(`<em><a href="${spotify}">Bleeds</a></em>`);
    expect(html).toContain("<em>Elsewhere</em>");
  });

  it("falls back to Spotify on the public page, in the same tab", () => {
    const html = renderToStaticMarkup(createElement(AlbumList, { list: list([entry({})]) }));
    expect(html).toMatch(new RegExp(`<a href="${spotify}"[^>]*title="Getting Killed on Spotify">Getting Killed</a>`));
    expect(html).not.toContain("target=");
  });
});

describe("Bandcamp links open in a new tab", () => {
  const url = "https://geese.bandcamp.com/album/getting-killed";
  const page = (e: Entry) => renderToStaticMarkup(createElement(AlbumList, { list: list([e]) }));
  const anchors = (html: string, href: string) => html.match(new RegExp(`<a href="${href}"[^>]*>`, "g")) ?? [];

  it("on the title, leaving the Spotify cover and tracks in the same tab", () => {
    const html = page(entry({ bandcamp_url: url, picks: ["t1"] }));
    expect(anchors(html, url)).toHaveLength(1);
    expect(anchors(html, url)[0]).toContain('target="_blank" rel="noopener"');
    expect(anchors(html, "https://open.spotify.com/album/a")[0]).not.toContain("target=");
    expect(anchors(html, "https://open.spotify.com/track/t1")[0]).not.toContain("target=");
  });

  it("on the cover too when the album's main link is Bandcamp, in the page and the export", () => {
    const e = entry({ spotify_url: url });
    for (const html of [page(e), renderWordPressHtml(list([e]))]) {
      expect(anchors(html, url)).toHaveLength(2);
      for (const a of anchors(html, url)) expect(a).toContain('target="_blank"');
    }
  });
});
