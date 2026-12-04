/** The first FULL_WIDTH_COUNT albums get a full-width row each; the rest sit
 * two to a row (21 and 22, 23 and 24, ...). */
export const FULL_WIDTH_COUNT = 20;

export function splitRanked<T>(ranked: T[], full = FULL_WIDTH_COUNT): { top: T[]; rest: T[] } {
  return { top: ranked.slice(0, full), rest: ranked.slice(full) };
}

/** Artist sort key: no accents, no case, no leading "The ". */
export function artistSortKey(artist: string): string {
  return artist
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^the\s+/, "");
}

/** A list whose positions past `after` aren't numbered: the first `after`
 * keep their order, the rest come back alphabetical by artist (then album).
 * `after` null numbers everything. */
export function splitNumbering<T extends { artist: string; album: string }>(
  ranked: T[],
  after: number | null,
): { numbered: T[]; alphabetical: T[] } {
  if (after === null) return { numbered: ranked, alphabetical: [] };
  const alphabetical = ranked.slice(after).sort(
    (a, b) =>
      artistSortKey(a.artist).localeCompare(artistSortKey(b.artist), "en") ||
      a.album.localeCompare(b.album, "en"),
  );
  return { numbered: ranked.slice(0, after), alphabetical };
}

/** Spotify serves each cover at 640px and, under a sibling id, at 300px.
 * Undefined for anything else (Bandcamp covers, an unknown URL shape). */
export function coverSrcSet(url: string): string | undefined {
  const match = /^(https:\/\/i\.scdn\.co\/image\/ab67616d0000)b273([0-9a-f]+)$/.exec(url);
  return match ? `${match[1]}1e02${match[2]} 300w, ${url} 640w` : undefined;
}

export const JUMP_SIZE = 25;

/** Jump links for a long list: one per block of JUMP_SIZE numbered albums,
 * plus one for the unnumbered section. Empty when there'd be only one. */
export function jumpLinks(numbered: { id: number }[], unnumbered: number): { label: string; target: number | null }[] {
  const links: { label: string; target: number | null }[] = [];
  for (let i = 0; i < numbered.length; i += JUMP_SIZE) {
    const last = Math.min(i + JUMP_SIZE, numbered.length);
    links.push({ label: last === i + 1 ? `${last}` : `${i + 1}–${last}`, target: numbered[i].id });
  }
  if (unnumbered > 0) links.push({ label: "A–Z", target: null });
  return links.length > 1 ? links : [];
}
