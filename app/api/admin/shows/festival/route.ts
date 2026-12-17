import { adminRoute } from "@/lib/api";
import { showFestivalSchema } from "@/lib/contract";
import { getDb } from "@/lib/db";
import { setShowsFestival } from "@/lib/repo";

// {ids, festival}: one festival on all of its shows at once.
export const POST = adminRoute(async (request) => {
  const { ids, festival } = showFestivalSchema.parse(await request.json());
  return Response.json({ updated: await setShowsFestival(getDb(), ids, festival) });
});
