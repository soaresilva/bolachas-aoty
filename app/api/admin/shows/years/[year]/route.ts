import { adminRoute, parseYear } from "@/lib/api";
import { getDb } from "@/lib/db";
import { getShowYear } from "@/lib/repo";

export const GET = adminRoute(async (_request, ctx: RouteContext<"/api/admin/shows/years/[year]">) => {
  const year = parseYear((await ctx.params).year);
  return Response.json(await getShowYear(getDb(), year));
});
