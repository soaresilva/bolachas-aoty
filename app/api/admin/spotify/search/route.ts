import { adminRoute, parseYear } from "@/lib/api";
import { searchAlbums } from "@/lib/spotify";

export const GET = adminRoute(async (request) => {
  const params = new URL(request.url).searchParams;
  const q = params.get("q")?.trim() ?? "";
  const year = parseYear(params.get("year") ?? "");
  if (!q) return Response.json({ hits: [] });
  return Response.json({ hits: await searchAlbums(q, year) });
});
