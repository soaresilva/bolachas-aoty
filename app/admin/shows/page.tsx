import { Suspense } from "react";
import { adminYear, adminYears } from "@/lib/config";
import { getDb } from "@/lib/db";
import { listShowYears } from "@/lib/repo";
import { requireAdminPage } from "../gate";
import { ShowsApp } from "./ShowsApp";

async function Gate({ searchParams }: { searchParams: PageProps<"/admin/shows">["searchParams"] }) {
  await requireAdminPage();
  const year = adminYear((await searchParams).year);
  const years = adminYears(await listShowYears(getDb()), year);
  return <ShowsApp key={year} year={year} years={years} />;
}

export default function ShowsPage({ searchParams }: PageProps<"/admin/shows">) {
  return (
    <Suspense fallback={<p className="p-6 text-zinc-500">Loading…</p>}>
      <Gate searchParams={searchParams} />
    </Suspense>
  );
}
