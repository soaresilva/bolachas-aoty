import { adminRoute, parseYear } from "@/lib/api";
import { getDb } from "@/lib/db";
import { getListWithEntries, startToday } from "@/lib/repo";

// Creates today's list as a copy of the original.
export const POST = adminRoute(async (_request, ctx: RouteContext<"/api/admin/lists/[year]/today">) => {
  const year = parseYear((await ctx.params).year);
  await startToday(getDb(), year);
  return Response.json(await getListWithEntries(getDb(), year));
});
