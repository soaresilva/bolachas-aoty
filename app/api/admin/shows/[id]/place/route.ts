import { adminRoute, parseId } from "@/lib/api";
import { placeSchema } from "@/lib/contract";
import { getDb } from "@/lib/db";
import { placeShow } from "@/lib/repo";

// {place: 3} ranks the show #3 in its year, {place: "shortlist"} unranks
// it, {place: "dismissed"} hides it from the shortlist too.
export const POST = adminRoute(async (request, ctx: RouteContext<"/api/admin/shows/[id]/place">) => {
  const id = parseId((await ctx.params).id);
  await placeShow(getDb(), id, placeSchema.parse(await request.json()).place);
  return Response.json({ ok: true });
});
