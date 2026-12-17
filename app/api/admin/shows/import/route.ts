import { adminRoute } from "@/lib/api";
import { getDb } from "@/lib/db";
import { importShows } from "@/lib/repo";
import { fetchAttended } from "@/lib/setlistfm";

// Pages through setlist.fm at under 2 requests a second: 20 shows a page.
export const maxDuration = 60;

// Imports every show attended on setlist.fm. Safe to repeat: see importShows.
export const POST = adminRoute(async () => {
  const { shows, skipped } = await fetchAttended();
  return Response.json({ ...(await importShows(getDb(), shows)), skipped });
});
