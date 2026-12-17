// Pure helpers for the shows admin: which shows may belong to the same
// festival. setlist.fm's API doesn't say, but a festival leaves a clear trace:
// several sets in one city over a few days.

import type { Show } from "./types";

/** How far (in days, either way) a festival's other shows are looked for. */
export const FESTIVAL_DAYS = 4;

const DAY_MS = 86_400_000;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
const cityKey = (city: string) => city.trim().toLocaleLowerCase();

type Dated = Pick<Show, "id" | "city" | "event_date" | "artist">;

/** The other shows in `show`'s city within `days` days of it, by date then
 * artist. None when the show has no city. */
export function festivalNeighbours<T extends Dated>(show: T, all: T[], days = FESTIVAL_DAYS): T[] {
  const city = cityKey(show.city);
  if (!city) return [];
  const day = dayNumber(show.event_date);
  return all
    .filter((s) => s.id !== show.id && cityKey(s.city) === city && Math.abs(dayNumber(s.event_date) - day) <= days)
    .sort((a, b) => a.event_date.localeCompare(b.event_date) || a.artist.localeCompare(b.artist));
}

/** `shows` grouped by date, in the order given: [date, shows][]. */
export function byDay<T extends Pick<Show, "event_date">>(shows: T[]): [string, T[]][] {
  const days = new Map<string, T[]>();
  for (const s of shows) days.set(s.event_date, [...(days.get(s.event_date) ?? []), s]);
  return [...days];
}

/** The festival names already used among `shows`, alphabetical: suggestions
 * that keep one festival spelled one way. */
export function festivalNames(shows: Pick<Show, "festival">[]): string[] {
  return [...new Set(shows.map((s) => s.festival).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

/** "Fri 6 Nov": a festival day, the same on every device. */
export function festivalDay(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}
