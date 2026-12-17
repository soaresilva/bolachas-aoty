import { adminRoute, parseYear } from "@/lib/api";
import { orderSchema } from "@/lib/contract";
import { getDb } from "@/lib/db";
import { reorderShows } from "@/lib/repo";

// Drag-and-drop sends the year's whole ranked order; anything but an exact
// permutation of its ranked shows is refused (400).
export const POST = adminRoute(async (request, ctx: RouteContext<"/api/admin/shows/years/[year]/order">) => {
  const year = parseYear((await ctx.params).year);
  await reorderShows(getDb(), year, orderSchema.parse(await request.json()).ids);
  return Response.json({ ok: true });
});
