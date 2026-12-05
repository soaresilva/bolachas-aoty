import { adminRoute, parseYear } from "@/lib/api";
import { SCRATCH_YEAR } from "@/lib/config";
import { listPatchSchema } from "@/lib/contract";
import { getDb } from "@/lib/db";
import { Invalid, deleteList, ensureList, getListWithEntries, updateList } from "@/lib/repo";

type Ctx = RouteContext<"/api/admin/lists/[year]">;

// The import token may read a list too: aoty_history.py needs what's on it.
export const GET = adminRoute(
  async (_request, ctx: Ctx) => {
    const year = parseYear((await ctx.params).year);
    await ensureList(getDb(), year);
    return Response.json(await getListWithEntries(getDb(), year));
  },
  { allowBearer: true },
);

export const PATCH = adminRoute(async (request, ctx: Ctx) => {
  const year = parseYear((await ctx.params).year);
  const list = await updateList(getDb(), year, listPatchSchema.parse(await request.json()));
  return Response.json(list);
});

// Only the smoke test's scratch list can be deleted, so no request can
// remove a real year.
export const DELETE = adminRoute(async (_request, ctx: Ctx) => {
  const year = parseYear((await ctx.params).year);
  if (year !== SCRATCH_YEAR) throw new Invalid(`only the ${SCRATCH_YEAR} scratch list can be deleted`);
  await deleteList(getDb(), year);
  return Response.json({ deleted: year });
});
