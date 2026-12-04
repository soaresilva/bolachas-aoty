// What /<year> and /<year>/today share.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPublishedAppearances, getPublishedList, getPublishedYears } from "@/lib/public";
import type { View } from "@/lib/types";
import { todayView } from "@/lib/views";
import { AlbumList } from "./AlbumList";
import { SiteShell } from "./SiteShell";

type Params = Promise<{ year: string }>;

export function yearOf(raw: string) {
  const year = Number(raw);
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null;
}

async function load(params: Params, view: View) {
  const year = yearOf((await params).year);
  return year ? getPublishedList(year, view) : null;
}

export async function yearMetadata(params: Params, view: View): Promise<Metadata> {
  const list = await load(params, view);
  if (!list) return {};
  const shown = view === "today" ? todayView(list) : list;
  const top = shown.ranked.slice(0, 3).map((e) => `${e.artist} - ${e.album}`).join(", ");
  return {
    title: view === "today" ? `${list.title}, seen today` : list.title,
    description: top ? `${shown.ranked.length} albums. Top 3: ${top}.` : undefined,
  };
}

async function YearList({ params, view }: { params: Params; view: View }) {
  const list = await load(params, view);
  if (!list) notFound();
  const toggle = list.today_published ? { then: `/${list.year}`, today: `/${list.year}/today` } : undefined;
  const [years, appearances] = await Promise.all([getPublishedYears(), getPublishedAppearances()]);
  return <AlbumList list={list} view={view} toggle={toggle} years={years} appearances={appearances} />;
}

export function YearPage({ params, view }: { params: Params; view: View }) {
  return (
    <Suspense fallback={<SiteShell><main className="mx-auto max-w-4xl px-4 py-24 text-center text-ink">Loading…</main></SiteShell>}>
      <YearList params={params} view={view} />
    </Suspense>
  );
}
