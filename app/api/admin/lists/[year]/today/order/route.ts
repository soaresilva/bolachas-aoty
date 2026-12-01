import { adminRoute, parseYear } from "@/lib/api";
import { orderSchema } from "@/lib/contract";
import { getDb } from "@/lib/db";
import { reorderToday } from "@/lib/repo";

export const POST = adminRoute(async (request, ctx: RouteContext<"/api/admin/lists/[year]/today/order">) => {
  const year = parseYear((await ctx.params).year);
  const { ids } = orderSchema.parse(await request.json());
  await reorderToday(getDb(), year, ids);
  return Response.json({ ok: true });
});
