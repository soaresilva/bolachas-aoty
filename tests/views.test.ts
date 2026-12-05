import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AlbumList } from "@/components/AlbumList";
import { FEATURED_YEAR, adminView, defaultAdminView } from "@/lib/config";
import { renderWordPressHtml } from "@/lib/export";
import type { Entry, ListWithEntries } from "@/lib/types";
import { dropped, movement, movementLabel, todayView } from "@/lib/views";

let n = 0;
/** An album at `then` on the original and `now` on today's list. */
function entry(then: number | null, now: number | null, over: Partial<Entry> = {}): Entry {
  n++;
  return {
    id: n, status: then === null ? "shortlist" : "ranked", position: then, spotify_album_id: `a${n}`,
    artist: `Artist ${n}`, album: `Album ${n}`, label: "", release_date: "2021-01-01", cover_url: "https://i.scdn.co/image/x",
    spotify_url: `https://open.spotify.com/album/a${n}`, bandcamp_url: "", tracks: [], picks: [], blurb: "",
    scrobbles: null, listens: null, today_position: now, today_note: "", added_later: false, last_played: null, ...over,
  };
}

function list(entries: Entry[], over: Partial<ListWithEntries> = {}): ListWithEntries {
  return {
    id: 1, year: 2021, title: "Favorite albums of 2021", intro: "Then intro", published: true,
    links: [{ label: "Then playlist", url: "https://example.com/then" }], unranked_after: null,
    today_started: true, today_published: true, today_intro: "", today_links: [], today_unranked_after: null,
    ranked: entries.filter((e) => e.status === "ranked").sort((a, b) => a.position! - b.position!),
    shortlist: [], dismissed: [], later: [], later_dismissed: [],
    today: entries.filter((e) => e.today_position !== null).sort((a, b) => a.today_position! - b.today_position!),
    ...over,
  };
}

describe("todayView", () => {
  it("shows today's order, falling back to the original's text, intro and links", () => {
    const view = todayView(list([entry(1, 2, { album: "Kept", blurb: "old words" }), entry(2, 1, { album: "Risen", blurb: "old", today_note: "new words" })]));
    expect(view.ranked.map((e) => [e.position, e.album, e.blurb])).toEqual([[1, "Risen", "new words"], [2, "Kept", "old words"]]);
    expect(view.intro).toBe("Then intro");
    expect(view.links[0].label).toBe("Then playlist");
  });

  it("uses today's intro, links and cut-off when set", () => {
    const links = [{ label: "Now", url: "https://example.com/now" }];
    const view = todayView(list([], { today_intro: "Now intro", today_links: links, unranked_after: 5, today_unranked_after: null }));
    expect(view).toMatchObject({ intro: "Now intro", links, unranked_after: null });
  });
});

describe("movement", () => {
  const all = { unranked_after: null, today_unranked_after: null };
  const cut = { unranked_after: 10, today_unranked_after: 10 };

  it("compares ranks", () => {
    expect(movement(entry(5, 2), all)).toEqual({ kind: "up", by: 3, was: 5 });
    expect(movement(entry(1, 3), all)).toEqual({ kind: "down", by: 2, was: 1 });
    expect(movement(entry(4, 4), all)).toEqual({ kind: "same", was: 4 });
    expect(movement(entry(null, 1), all)).toEqual({ kind: "new" });
    expect(movement(entry(3, null), all)).toBeNull();
  });

  it("calls an album that was only shortlisted or dismissed new", () => {
    expect(movement(entry(null, 1, { status: "dismissed" }), all)).toEqual({ kind: "new" });
  });

  it("never computes a distance from or to an unnumbered place", () => {
    expect(movement(entry(11, 2), cut)).toEqual({ kind: "from-unranked" });
    expect(movement(entry(10, 11), cut)).toEqual({ kind: "was", was: 10 });
    expect(movement(entry(11, 12), cut)).toBeNull();
    expect(movement(entry(null, 12), cut)).toEqual({ kind: "new" });
    expect(movement(entry(11, 12), { unranked_after: 10, today_unranked_after: null })).toEqual({ kind: "from-unranked" });
  });

  it("is labelled in text and in words", () => {
    expect(movementLabel({ kind: "up", by: 3, was: 5 })).toEqual({ text: "▲ 3 · was #5", spoken: "Up 3, was number 5" });
    expect(movementLabel({ kind: "down", by: 2, was: 1 }).text).toBe("▼ 2 · was #1");
    expect(movementLabel({ kind: "new" }).text).toBe("New");
  });
});

describe("dropped", () => {
  it("lists albums gone from today's list: numbered by old rank, then the rest by artist", () => {
    const source = list(
      [
        entry(4, null, { artist: "Zola" }), entry(3, null, { artist: "The Beths" }), entry(2, null, { artist: "Wet Leg" }),
        entry(1, 1), entry(null, null, { artist: "Candidate" }),
      ],
      { unranked_after: 2 },
    );
    expect(dropped(source).map((d) => [d.entry.artist, d.was])).toEqual([["Wet Leg", 2], ["The Beths", null], ["Zola", null]]);
  });
});

describe("the page", () => {
  const source = list([
    entry(1, 2, { album: "Former top", blurb: "then words" }),
    entry(2, null, { album: "Faded" }),
    entry(null, 1, { album: "Late find", today_note: "only today" }),
  ]);
  const toggle = { then: "/2021", today: "/2021/today" };
  const years = [{ year: 2022, today: false }, { year: 2021, today: true }, { year: 2020, today: true }];
  const render = (view: "then" | "today", t: typeof toggle | undefined = toggle) =>
    renderToStaticMarkup(createElement(AlbumList, { list: source, view, toggle: t, years }));

  it("today: toggle, movement, notes and the dropped section", () => {
    const html = render("today");
    expect(html).toContain('<a href="/2021"');
    expect(html).toMatch(/aria-current="page"[^>]*>Today</);
    expect(html).toContain("Down 1, was number 1");
    expect(html).toContain("New: not on the list at the time");
    expect(html).toContain("only today");
    expect(html.indexOf("Late find")).toBeLessThan(html.indexOf("Former top"));
    expect(html).toMatch(/No longer on the list.*Faded.*was #2/);
    expect(html).toContain('href="/2020/today"');
    expect(html).toContain('href="/2022"');
  });

  it("at the time: the original order, nothing from today, a link across", () => {
    const html = render("then");
    expect(html).toContain('<a href="/2021/today"');
    expect(html).toContain('href="/2020"');
    for (const leak of ["Late find", "only today", "was number", "No longer on the list"]) expect(html).not.toContain(leak);
    expect(html.indexOf("Former top")).toBeLessThan(html.indexOf("Faded"));
  });

  it("has no toggle when there is no today view", () => {
    expect(renderToStaticMarkup(createElement(AlbumList, { list: source }))).not.toContain("Version of this list");
  });

  it("exports today's order to WordPress", () => {
    const html = renderWordPressHtml(todayView(source));
    expect(html.indexOf("Late find")).toBeLessThan(html.indexOf("Former top"));
    expect(html).not.toContain("Faded");
  });
});

describe("adminView", () => {
  it("is the view asked for, else the fallback", () => {
    expect([adminView("today"), adminView(["today"]), adminView("x"), adminView(undefined), adminView(null)]).toEqual(["today", "today", "then", "then", "then"]);
    expect([adminView("then", "today"), adminView(undefined, "today"), adminView("x", "today")]).toEqual(["then", "today", "today"]);
  });

  it("opens earlier years in the today view and the featured year as it was", () => {
    expect([defaultAdminView(FEATURED_YEAR), defaultAdminView(FEATURED_YEAR - 1), defaultAdminView(2010)]).toEqual(["then", "today", "today"]);
  });
});
