import { connection } from "next/server";
import { getDb } from "./db";
import { SCRATCH_YEAR } from "./config";
import { getListWithEntries, listPublishedAppearances, listPublishedYears } from "./repo";
import type { ListWithEntries, View } from "./types";

/** What the public may see of a list: null unless published (the today view
 * also needs its own switch), candidates left out. */
export function publicList(list: ListWithEntries | null, view: View): ListWithEntries | null {
  if (!list?.published || (view === "today" && !list.today_published)) return null;
  return { ...list, today: view === "today" ? list.today : [], shortlist: [], dismissed: [], later: [], later_dismissed: [] };
}

/** The list as the public sees it.
 *
 * Deliberately uncached: every visit reads Postgres (one small query). With
 * page caching (use cache + revalidateTag), Vercel's CDN kept serving the
 * pre-edit page for many requests after each admin change; for a low-traffic
 * list, an edit you can't see is worse than a few ms of database time.
 * connection() marks the read as request-time so nothing gets prerendered. */
export async function getPublishedList(year: number, view: View = "then"): Promise<ListWithEntries | null> {
  await connection();
  return publicList(await getListWithEntries(getDb(), year), view);
}

/** Years with a published list, newest first, for the links between years. */
export async function getPublishedYears() {
  await connection();
  return listPublishedYears(getDb());
}

/** Every album on every published list, for the links between an artist's years. */
export async function getPublishedAppearances() {
  await connection();
  return listPublishedAppearances(getDb(), SCRATCH_YEAR);
}
