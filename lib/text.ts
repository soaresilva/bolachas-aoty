/** Plain text to paragraphs: blank lines separate paragraphs, single line
 * breaks stay line breaks. No markup is interpreted, so nothing typed in
 * the admin can inject HTML into the page. */
export function paragraphs(text: string): string[][] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.split("\n").map((l) => l.trim()).filter(Boolean))
    .filter((lines) => lines.length > 0);
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export const trackUrl = (id: string) => `https://open.spotify.com/track/${id}`;

/** The picked tracks in pick order, skipping any no longer on the album. */
export function pickedTracks<T extends { id: string }>(tracks: T[], picks: string[]): T[] {
  return picks.map((p) => tracks.find((t) => t.id === p)).filter((t): t is T => !!t);
}

/** Where the album title links: its Bandcamp page, else its main link when
 * that is Spotify or Bandcamp (an album that isn't on Spotify), else null for
 * plain text. */
export function titleLink(e: { bandcamp_url: string; spotify_url: string }): string | null {
  if (e.bandcamp_url) return e.bandcamp_url;
  return ["Spotify", "Bandcamp"].includes(linkSite(e.spotify_url)) ? e.spotify_url : null;
}

/** Link attributes for an album link: Bandcamp pages open in a new tab. */
export function newTabForBandcamp(url: string) {
  return linkSite(url) === "Bandcamp" ? ({ target: "_blank", rel: "noopener" } as const) : {};
}

/** The admin's links box: one "Label | URL" per line. A line without a
 * label uses the URL's site. */
export function parseLinks(text: string): { label: string; url: string }[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const bar = line.lastIndexOf("|");
      const url = (bar === -1 ? line : line.slice(bar + 1)).trim();
      const label = bar === -1 ? linkSite(url) : line.slice(0, bar).trim();
      return { label, url };
    });
}

export function formatLinks(links: { label: string; url: string }[]): string {
  return links.map((l) => `${l.label} | ${l.url}`).join("\n");
}

/** Where an album link goes, for labels: "Spotify", "Bandcamp", or the
 * bare host for anything else (albums not on Spotify are imported with
 * their Bandcamp page instead). */
export function linkSite(url: string): string {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the web";
  }
  if (host === "open.spotify.com" || host.endsWith(".spotify.com")) return "Spotify";
  if (host === "bandcamp.com" || host.endsWith(".bandcamp.com")) return "Bandcamp";
  return host;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A show's YYYY-MM-DD date in parts for display: "Oct", "24", "2026". */
export function showDateParts(date: string) {
  const [year, month, day] = date.split("-");
  return { month: MONTHS[Number(month) - 1] ?? "", day: String(Number(day)), year };
}

/** Where a show was: "Venue · City · Country", leaving out what's missing. */
export function showPlace(show: { venue: string; city: string; country: string }) {
  return [show.venue, show.city, show.country].filter(Boolean).join(" · ");
}
