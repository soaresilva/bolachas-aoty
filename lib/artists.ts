// Artists across the published years. Pure.
// Names are matched whole: Spotify joins collaborators with ", ", but some
// artists have a comma in their name, so nothing is split.
import { artistSortKey } from "./layout";
import type { Appearance } from "./types";

export const albumAnchor = (id: number) => `album-${id}`;

/** Where an album sits on its year's public page. */
export const albumHref = (a: { year: number; id: number }) => `/${a.year}#${albumAnchor(a.id)}`;

function byArtist(appearances: Appearance[]) {
  const groups = new Map<string, Appearance[]>();
  for (const a of appearances) {
    const key = artistSortKey(a.artist);
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  groups.delete("various artists");
  return groups;
}

/** For a year's page: given an artist, their albums on other years' lists, oldest first. */
export function otherYears(appearances: Appearance[], year: number): (artist: string) => Appearance[] {
  const groups = byArtist(appearances.filter((a) => a.year !== year));
  return (artist) => [...(groups.get(artistSortKey(artist)) ?? [])].sort((a, b) => a.year - b.year);
}

/** Artists on at least two years' lists: most years first, then by name.
 * The name is the spelling on their latest list. */
export function returningArtists(appearances: Appearance[]): { artist: string; years: number; albums: Appearance[] }[] {
  return [...byArtist(appearances).values()]
    .map((group) => {
      const albums = [...group].sort((a, b) => a.year - b.year);
      return { artist: albums[albums.length - 1].artist, years: new Set(albums.map((a) => a.year)).size, albums };
    })
    .filter((a) => a.years > 1)
    .sort((a, b) => b.years - a.years || artistSortKey(a.artist).localeCompare(artistSortKey(b.artist), "en"));
}
