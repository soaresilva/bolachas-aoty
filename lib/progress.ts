// How far along the writing is, for the admin's counts and filter. Pure.
import { pickedTracks, linkSite } from "./text";
import type { Entry } from "./types";

export type Part = "text" | "picks" | "bandcamp";
export type Filter = "all" | "any" | Part;
export type Count = { part: Part; label: string; done: number; of: number };

type Written = Pick<Entry, "blurb" | "tracks" | "picks" | "bandcamp_url" | "spotify_url">;

const PARTS: { part: Part; label: string; applies: (e: Written) => boolean; done: (e: Written) => boolean }[] = [
  { part: "text", label: "text", applies: () => true, done: (e) => e.blurb.trim() !== "" },
  // An album with no tracklist can't have key tracks.
  { part: "picks", label: "key tracks", applies: (e) => e.tracks.length > 0, done: (e) => pickedTracks(e.tracks, e.picks).length > 0 },
  // One whose main link is already Bandcamp has its Bandcamp page.
  { part: "bandcamp", label: "Bandcamp page", applies: () => true, done: (e) => !!e.bandcamp_url || linkSite(e.spotify_url) === "Bandcamp" },
];

export function missingParts(e: Written): Part[] {
  return PARTS.filter((p) => p.applies(e) && !p.done(e)).map((p) => p.part);
}

export function matchesFilter(e: Written, filter: Filter): boolean {
  if (filter === "all") return true;
  const missing = missingParts(e);
  return filter === "any" ? missing.length > 0 : missing.includes(filter);
}

export function writingProgress(entries: Written[]): Count[] {
  return PARTS.map(({ part, label, applies, done }) => {
    const counted = entries.filter(applies);
    return { part, label, done: counted.filter(done).length, of: counted.length };
  });
}
