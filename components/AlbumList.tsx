import { splitNumbering, splitRanked } from "@/lib/layout";
import { bandcampLink, linkSite, newTabForBandcamp, paragraphs, pickedTracks, trackUrl } from "@/lib/text";
import type { ListWithEntries } from "@/lib/types";
import { SiteShell } from "./SiteShell";

function Text({ text, className }: { text: string; className?: string }) {
  return (
    <div className={className}>
      {paragraphs(text).map((lines, i) => (
        <p key={i}>
          {lines.map((line, j) => (
            <span key={j}>
              {j > 0 && <br />}
              {line}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

type Entry = ListWithEntries["ranked"][number];

function Cover({ e, compact = false }: { e: Entry; compact?: boolean }) {
  return (
    <a href={e.spotify_url} {...newTabForBandcamp(e.spotify_url)} className={`block self-start ${compact ? "mx-auto sm:max-w-[260px]" : ""}`} aria-label={`${e.artist}, ${e.album} on ${linkSite(e.spotify_url)}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Spotify's and Bandcamp's CDNs serve sized covers already */}
      <img
        src={e.cover_url}
        alt=""
        width={640}
        height={640}
        loading={e.position! <= 3 ? "eager" : "lazy"}
        className="aspect-square w-full bg-steel-deep object-cover shadow-xl shadow-navy/40"
      />
    </a>
  );
}

function Details({ e, compact = false, numbered = true }: { e: Entry; compact?: boolean; numbered?: boolean }) {
  const picks = pickedTracks(e.tracks, e.picks);
  const bandcamp = bandcampLink(e);
  return (
    <div className={`min-w-0 ${compact ? "text-center" : ""}`}>
      {numbered && (
        <p
          className={`${compact ? "text-4xl" : "text-6xl"} font-extrabold leading-none tracking-tighter tabular-nums text-navy`}
          aria-label={`Number ${e.position}`}
        >
          {e.position}
        </p>
      )}
      <h2 className={`${numbered ? (compact ? "mt-3" : "mt-4") : "mt-0"} ${compact ? "text-2xl" : "text-3xl"} font-extrabold tracking-tight`}>{e.artist}</h2>
      <p className={`mt-1 ${compact ? "text-lg" : "text-xl"} italic text-ink`}>
        {bandcamp ? (
          <a href={bandcamp} target="_blank" rel="noopener" className="underline decoration-1 underline-offset-4 hover:text-navy" title={`${e.album} on Bandcamp`}>
            {e.album}
          </a>
        ) : (
          e.album
        )}
      </p>
      {e.label && <p className="mt-3 text-sm font-bold uppercase tracking-wider text-ink/80">{e.label}</p>}
      {picks.length > 0 && (
        <ul className={`mt-5 flex flex-wrap gap-2 ${compact ? "justify-center" : ""}`} aria-label="Key tracks">
          {picks.map((t) => (
            <li key={t.id}>
              {/* bolachas.org's button: black with the blue accent */}
              <a
                href={trackUrl(t.id)}
                className="inline-flex items-center gap-2 bg-black px-3.5 py-1.5 text-sm font-medium text-sky hover:bg-navy hover:text-white"
              >
                <span aria-hidden className="text-[0.6rem]">▶</span>
                {t.name}
              </a>
            </li>
          ))}
        </ul>
      )}
      {e.blurb && <Text text={e.blurb} className={`mt-5 max-w-prose space-y-4 ${compact ? "mx-auto text-base" : "text-lg"} leading-relaxed`} />}
    </div>
  );
}

/** The list as visitors see it. Shared by the public page and the admin
 * preview. `years` are the published lists, for the links between years. */
export function AlbumList({ list, years = [] }: { list: ListWithEntries; years?: number[] }) {
  const { numbered, alphabetical } = splitNumbering(list.ranked, list.unranked_after);
  const { top, rest } = splitRanked(numbered);
  return (
    <SiteShell>
      <main className="mx-auto w-full max-w-4xl px-4 pb-20 sm:px-6">
        <header className="pt-12 pb-12 text-center sm:pt-16">
          <p className="text-sm font-bold uppercase tracking-wider text-ink">
            <span className="border-b-2 border-navy">Albums of the year · {list.year}</span>
          </p>
          <h1 className="mx-auto mt-5 max-w-3xl text-4xl font-extrabold tracking-tight text-balance sm:text-6xl">
            {list.title}
          </h1>
          {list.intro && (
            <Text text={list.intro} className="mx-auto mt-6 max-w-prose space-y-4 text-lg leading-relaxed text-ink" />
          )}
          {list.links.length > 0 && (
            <ul className="mt-8 flex flex-wrap justify-center gap-2" aria-label="Playlists and links">
              {list.links.map((l) => (
                <li key={l.url}>
                  <a href={l.url} className="inline-flex items-center gap-2 bg-black px-4 py-2 text-base font-medium text-sky hover:bg-navy hover:text-white">
                    <span aria-hidden className="text-[0.6rem]">▶</span>
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {years.length > 1 && (
            <nav aria-label="Other years" className="mt-8 flex justify-center gap-4 text-base font-bold">
              {years.map((y) =>
                y === list.year ? (
                  <span key={y} aria-current="page" className="text-navy">{y}</span>
                ) : (
                  <a key={y} href={`/${y}`} className="text-ink underline hover:text-navy">{y}</a>
                ),
              )}
            </nav>
          )}
        </header>

        <ol className="divide-y divide-black/15 border-t border-black/15">
          {top.map((e) => (
            <li key={e.id} id={`n${e.position}`} className="grid gap-6 py-10 sm:grid-cols-[260px_1fr] sm:gap-8">
              <Cover e={e} />
              <Details e={e} />
            </li>
          ))}
        </ol>

        {rest.length > 0 && (
          <ol className="grid gap-x-8 gap-y-12 border-t border-black/15 pt-10 sm:grid-cols-2">
            {rest.map((e) => (
              <li key={e.id} id={`n${e.position}`} className="min-w-0">
                <Cover e={e} compact />
                <div className="mt-5">
                  <Details e={e} compact />
                </div>
              </li>
            ))}
          </ol>
        )}

        {alphabetical.length > 0 && (
          <section aria-labelledby="alphabetical" className="mt-14 border-t border-black/15 pt-10">
            <h2 id="alphabetical" className="mb-10 text-center text-2xl font-extrabold tracking-tight">
              And {alphabetical.length} more favorites, in alphabetical order
            </h2>
            <ul className="grid gap-x-8 gap-y-12 sm:grid-cols-2">
              {alphabetical.map((e) => (
                <li key={e.id} id={`a${e.id}`} className="min-w-0">
                  <Cover e={e} compact />
                  <div className="mt-5">
                    <Details e={e} compact numbered={false} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </SiteShell>
  );
}
