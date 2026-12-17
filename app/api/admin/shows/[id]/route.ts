import { adminRoute, parseId } from "@/lib/api";
import { showPatchSchema } from "@/lib/contract";
import { getDb } from "@/lib/db";
import { updateShow } from "@/lib/repo";

export const PATCH = adminRoute(async (request, ctx: RouteContext<"/api/admin/shows/[id]">) => {
  const id = parseId((await ctx.params).id);
  return Response.json(await updateShow(getDb(), id, showPatchSchema.parse(await request.json())));
});
