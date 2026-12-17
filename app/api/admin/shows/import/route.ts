import { adminRoute } from "@/lib/api";
import { showImportSchema } from "@/lib/contract";
import { getDb } from "@/lib/db";
import { importShows } from "@/lib/repo";
import { fetchAttended } from "@/lib/setlistfm";

export const maxDuration = 60;

// Imports one batch of the shows attended on setlist.fm, from `page` on
// (20 shows a page): a long history doesn't fit in one function call. The
// reply's `next` is the page to send next, null when done. Each batch is
// saved as it comes, and repeating one is safe: see importShows.
export const POST = adminRoute(async (request) => {
  const { page } = showImportSchema.parse(await request.json().catch(() => ({})));
  const { shows, skipped, next, total } = await fetchAttended({ from: page });
  return Response.json({ ...(await importShows(getDb(), shows)), skipped, next, total });
});
