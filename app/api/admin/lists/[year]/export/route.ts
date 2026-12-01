import { adminRoute, parseYear } from "@/lib/api";
import { adminView } from "@/lib/config";
import { getDb } from "@/lib/db";
import { renderWordPressHtml } from "@/lib/export";
import { NotFound, getListWithEntries } from "@/lib/repo";
import { todayView } from "@/lib/views";

export const GET = adminRoute(async (request, ctx: RouteContext<"/api/admin/lists/[year]/export">) => {
  const year = parseYear((await ctx.params).year);
  const view = adminView(new URL(request.url).searchParams.get("view"));
  const list = await getListWithEntries(getDb(), year);
  if (!list || (view === "today" && !list.today_started)) throw new NotFound(`no list for ${year}`);
  return new Response(renderWordPressHtml(view === "today" ? todayView(list) : list), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `attachment; filename="aoty-${year}${view === "today" ? "-today" : ""}.html"`,
    },
  });
});
