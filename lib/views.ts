// The today view, derived from a list. Pure, so the public page, the admin,
// the preview and the WordPress export agree on it.
import { artistSortKey } from "./layout";
import type { Entry, ListWithEntries } from "./types";

/** The list as the today view shows it, in the same shape as the original so
 * the same layout renders both: `ranked` is today's order, and intro, links
 * and album text fall back to the original's where today has none. */
export function todayView(list: ListWithEntries): ListWithEntries {
  return {
    ...list,
    intro: list.today_intro || list.intro,
    links: list.today_links.length ? list.today_links : list.links,
    unranked_after: list.today_unranked_after,
    ranked: list.today.map((e) => ({ ...e, position: e.today_position, blurb: e.today_note || e.blurb })),
  };
}

/** How an album on today's list compares with the list at the time. */
export type Movement =
  | { kind: "new" }
  | { kind: "up" | "down"; by: number; was: number }
  | { kind: "same" | "was"; was: number }
  | { kind: "from-unranked" };

const numberedAt = (position: number, after: number | null) => after === null || position <= after;

/** Null when there is nothing to say: unnumbered both then and now. A
 * position past a list's "number only the first N" has no visible rank, so
 * no distance is ever computed from or to it. */
export function movement(
  e: Pick<Entry, "status" | "position" | "today_position">,
  list: Pick<ListWithEntries, "unranked_after" | "today_unranked_after">,
): Movement | null {
  if (e.today_position === null) return null;
  if (e.status !== "ranked" || e.position === null) return { kind: "new" };
  const was = e.position;
  const then = numberedAt(was, list.unranked_after);
  const now = numberedAt(e.today_position, list.today_unranked_after);
  if (!then) return now ? { kind: "from-unranked" } : null;
  if (!now) return { kind: "was", was };
  const by = was - e.today_position;
  if (by === 0) return { kind: "same", was };
  return { kind: by > 0 ? "up" : "down", by: Math.abs(by), was };
}

/** The badge text, and the same said in words for screen readers. */
export function movementLabel(m: Movement): { text: string; spoken: string } {
  switch (m.kind) {
    case "new":
      return { text: "New", spoken: "New: not on the list at the time" };
    case "up":
    case "down":
      return {
        text: `${m.kind === "up" ? "▲" : "▼"} ${m.by} · was #${m.was}`,
        spoken: `${m.kind === "up" ? "Up" : "Down"} ${m.by}, was number ${m.was}`,
      };
    case "same":
      return { text: `= was #${m.was}`, spoken: `Same place, number ${m.was}` };
    case "was":
      return { text: `Was #${m.was}`, spoken: `Was number ${m.was}` };
    case "from-unranked":
      return { text: "▲ unranked at the time", spoken: "Up: it had no number at the time" };
  }
}

/** Albums on the list at the time that aren't on today's: the numbered ones
 * by their old rank (`was`), then the unnumbered ones by artist (`was` null).
 * Only the original ranking is consulted, so a candidate that was never on a
 * list can't appear. */
export function dropped(list: ListWithEntries): { entry: Entry; was: number | null }[] {
  return list.ranked
    .filter((e) => e.today_position === null)
    .map((entry) => ({ entry, was: numberedAt(entry.position!, list.unranked_after) ? entry.position : null }))
    .sort(
      (a, b) =>
        (a.was ?? Infinity) - (b.was ?? Infinity) ||
        artistSortKey(a.entry.artist).localeCompare(artistSortKey(b.entry.artist), "en"),
    );
}
