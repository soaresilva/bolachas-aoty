import type { Metadata } from "next";
import { Suspense } from "react";
import { ArtistList } from "@/components/ArtistList";
import { SiteShell } from "@/components/SiteShell";
import { getPublishedAppearances } from "@/lib/public";

export const metadata: Metadata = {
  title: "Returning artists",
  description: "The artists who have been on Bolachas' albums of the year more than once.",
};

async function Artists() {
  return <ArtistList appearances={await getPublishedAppearances()} />;
}

export default function Page() {
  return (
    <Suspense fallback={<SiteShell><main className="mx-auto max-w-4xl px-4 py-24 text-center text-ink">Loading…</main></SiteShell>}>
      <Artists />
    </Suspense>
  );
}
