import Link from "next/link";
import { Suspense } from "react";
import { AlbumList } from "@/components/AlbumList";
import { SCRATCH_YEAR, adminView, adminYear } from "@/lib/config";
import { getDb } from "@/lib/db";
import { ensureList, getListWithEntries, listPublishedAppearances } from "@/lib/repo";
import { requireAdminPage } from "../gate";

// The page as it will look once published, read straight from the database.
async function Preview({ searchParams }: { searchParams: PageProps<"/admin/preview">["searchParams"] }) {
  await requireAdminPage();
  const params = await searchParams;
  const year = adminYear(params.year);
  await ensureList(getDb(), year);
  const list = (await getListWithEntries(getDb(), year))!;
  const view = list.today_started ? adminView(params.view) : "then";
  const published = list.published && (view === "then" || list.today_published);
  const appearances = await listPublishedAppearances(getDb(), SCRATCH_YEAR);
  const href = (v: string) => `/admin/preview?year=${year}&view=${v}`;
  return (
    <>
      <div className="sticky top-0 z-10 bg-amber-400 px-4 py-2 text-center text-sm font-medium text-black">
        Preview{published ? " (published)" : " (draft, not public)"} · <Link href={`/admin?year=${year}&view=${view}`} className="underline">back to admin</Link>
      </div>
      <AlbumList list={list} view={view} toggle={list.today_started ? { then: href("then"), today: href("today") } : undefined} appearances={appearances} />
    </>
  );
}

export default function PreviewPage({ searchParams }: PageProps<"/admin/preview">) {
  return (
    <Suspense fallback={<p className="p-6 text-zinc-500">Loading…</p>}>
      <Preview searchParams={searchParams} />
    </Suspense>
  );
}
