import { adminRoute } from "@/lib/api";
import { showAddSchema } from "@/lib/contract";
import { getDb } from "@/lib/db";
import { addShow } from "@/lib/repo";

// A show that isn't on setlist.fm, added by hand to its year's shortlist.
export const POST = adminRoute(async (request) => {
  return Response.json(await addShow(getDb(), showAddSchema.parse(await request.json())));
});
