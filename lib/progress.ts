// How far along the writing is, for the admin. Pure.
import { pickedTracks, linkSite } from "./text";
import type { Entry } from "./types";

export type Count = { label: string; done: number; of: number };

type Written = Pick<Entry, "blurb" | "tracks" | "picks" | "bandcamp_url" | "spotify_url">;

/** An album with no tracklist can't have key tracks, so it isn't counted
 * there. One whose main link is already Bandcamp has its Bandcamp page. */
export function writingProgress(entries: Written[]): Count[] {
  const withTracks = entries.filter((e) => e.tracks.length > 0);
  return [
    { label: "text", done: entries.filter((e) => e.blurb.trim()).length, of: entries.length },
    { label: "key tracks", done: withTracks.filter((e) => pickedTracks(e.tracks, e.picks).length > 0).length, of: withTracks.length },
    { label: "Bandcamp page", done: entries.filter((e) => e.bandcamp_url || linkSite(e.spotify_url) === "Bandcamp").length, of: entries.length },
  ];
}
