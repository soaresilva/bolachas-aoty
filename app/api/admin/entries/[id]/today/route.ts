import { adminRoute, parseId } from "@/lib/api";
import { todayPlaceSchema } from "@/lib/contract";
import { getDb } from "@/lib/db";
import { placeToday } from "@/lib/repo";

export const POST = adminRoute(async (request, ctx: RouteContext<"/api/admin/entries/[id]/today">) => {
  const id = parseId((await ctx.params).id);
  const { place } = todayPlaceSchema.parse(await request.json());
  await placeToday(getDb(), id, place);
  return Response.json({ ok: true });
});
