import { Suspense } from "react";
import { adminView, adminYear, adminYears, defaultAdminView } from "@/lib/config";
import { getDb } from "@/lib/db";
import { listYears } from "@/lib/repo";
import { AdminApp } from "./AdminApp";
import { requireAdminPage } from "./gate";

async function Gate({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  await requireAdminPage();
  const params = await searchParams;
  const year = adminYear(params.year);
  const view = adminView(params.view, defaultAdminView(year));
  const years = adminYears(await listYears(getDb()), year);
  return <AdminApp key={`${year}-${view}`} year={year} view={view} years={years} />;
}

export default function AdminPage({ searchParams }: PageProps<"/admin">) {
  return (
    <Suspense fallback={<p className="p-6 text-zinc-500">Loading…</p>}>
      <Gate searchParams={searchParams} />
    </Suspense>
  );
}
