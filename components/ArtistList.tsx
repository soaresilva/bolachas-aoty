import { albumHref, returningArtists } from "@/lib/artists";
import type { Appearance } from "@/lib/types";
import { SiteShell } from "./SiteShell";

/** The artists who have been on more than one year's list. */
export function ArtistList({ appearances }: { appearances: Appearance[] }) {
  const artists = returningArtists(appearances);
  return (
    <SiteShell>
      <main className="mx-auto w-full max-w-4xl px-4 pb-20 sm:px-6">
        <header className="py-12 text-center sm:pt-16">
          <p className="text-sm font-bold uppercase tracking-wider text-ink">
            <span className="border-b-2 border-navy">Albums of the year</span>
          </p>
          <h1 className="mx-auto mt-5 max-w-3xl text-4xl font-extrabold tracking-tight text-balance sm:text-6xl">Returning artists</h1>
          <p className="mx-auto mt-6 max-w-prose text-lg text-ink">
            {artists.length > 0
              ? `${artists.length === 1 ? "1 artist has" : `${artists.length} artists have`} been on the list in more than one year.`
              : "No artist has been on the list in two different years yet."}
          </p>
          <p className="mt-6">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- "/" is a redirect handler, not a page */}
            <a href="/" className="text-base font-bold underline underline-offset-4 hover:text-navy">Latest list</a>
          </p>
        </header>
        <ul className="divide-y divide-black/15 border-t border-black/15">
          {artists.map(({ artist, years, albums }) => (
            <li key={artist} className="grid gap-2 py-6 sm:grid-cols-[260px_1fr] sm:gap-8">
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight">{artist}</h2>
                <p className="text-sm text-ink">{years} years</p>
              </div>
              <ul className="space-y-1 text-lg">
                {albums.map((a) => (
                  <li key={a.id}>
                    <a href={albumHref(a)} className="underline decoration-1 underline-offset-4 hover:text-navy">
                      <span className="font-bold tabular-nums">{a.year}</span>
                      {a.position !== null && <span className="tabular-nums"> · #{a.position}</span>} · <span className="italic">{a.album}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </main>
    </SiteShell>
  );
}
