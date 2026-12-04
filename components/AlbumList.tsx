import Link from "next/link";
import { albumAnchor, albumHref, otherYears } from "@/lib/artists";
import { coverSrcSet, jumpLinks, splitNumbering, splitRanked } from "@/lib/layout";
import { linkSite, newTabForBandcamp, paragraphs, pickedTracks, titleLink, trackUrl } from "@/lib/text";
import type { Appearance, ListWithEntries, View } from "@/lib/types";
import { dropped, movement, movementLabel, todayView, type Movement } from "@/lib/views";
import { AlbumLink } from "./AlbumLink";
import { ScrollToHash } from "./ScrollToHash";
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
        srcSet={coverSrcSet(e.cover_url)}
        sizes="(min-width: 640px) 260px, calc(100vw - 2rem)"
        alt=""
        width={640}
        height={640}
        loading={e.position! <= 3 ? "eager" : "lazy"}
        className="aspect-square w-full bg-steel-deep object-cover shadow-xl shadow-navy/40"
      />
    </a>
  );
}

function Badge({ move }: { move: Movement }) {
  const { text, spoken } = movementLabel(move);
  const strong = move.kind === "new";
  return (
    <p className="mt-2">
      <span className={`inline-block px-2 py-0.5 text-sm font-bold tabular-nums ${strong ? "bg-black text-sky" : "bg-navy text-white"}`}>
        <span aria-hidden>{text}</span>
        <span className="sr-only">{spoken}</span>
      </span>
    </p>
  );
}

function Details({ e, compact = false, numbered = true, move, also }: { e: Entry; compact?: boolean; numbered?: boolean; move?: Movement | null; also: Appearance[] }) {
  const picks = pickedTracks(e.tracks, e.picks);
  const link = titleLink(e);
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
      {move && <Badge move={move} />}
      <h2 className={`${numbered || move ? (compact ? "mt-3" : "mt-4") : "mt-0"} ${compact ? "text-2xl" : "text-3xl"} font-extrabold tracking-tight`}>{e.artist}</h2>
      <p className={`mt-1 ${compact ? "text-lg" : "text-xl"} italic text-ink`}>
        {link ? (
          <a href={link} {...newTabForBandcamp(link)} className="underline decoration-1 underline-offset-4 hover:text-navy" title={`${e.album} on ${linkSite(link)}`}>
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
      {also.length > 0 && (
        <p className="mt-4 text-sm text-ink">
          Also on the list:{" "}
          {also.map((a, i) => (
            <span key={a.id}>
              {i > 0 && ", "}
              <a href={albumHref(a)} title={a.album} className="underline underline-offset-4 hover:text-navy">
                {a.position === null ? a.year : `#${a.position} in ${a.year}`}
              </a>
            </span>
          ))}
        </p>
      )}
      <p className="mt-3">
        <AlbumLink anchor={albumAnchor(e.id)} name={`${e.artist}, ${e.album}`} />
      </p>
    </div>
  );
}

/** The list as visitors see it. Shared by the public page and the admin
 * preview. `view` picks the list at the time or today's; `toggle` (set when
 * both can be seen) is where each lives; `years` are the published lists,
 * for the links between years; `appearances` are their albums, for the
 * links between an artist's years. */
export function AlbumList({
  list: source,
  view = "then",
  toggle,
  years = [],
  appearances = [],
}: {
  list: ListWithEntries;
  view?: View;
  toggle?: Record<View, string>;
  years?: { year: number; today: boolean }[];
  appearances?: Appearance[];
}) {
  const list = view === "today" ? todayView(source) : source;
  // todayView overwrote `position` with today's rank, so compare the source entries.
  const sources = new Map(source.today.map((e) => [e.id, e]));
  const moveOf = (e: Entry) => (view === "today" ? movement(sources.get(e.id)!, source) : null);
  const gone = view === "today" ? dropped(source) : [];
  const { numbered, alphabetical } = splitNumbering(list.ranked, list.unranked_after);
  const { top, rest } = splitRanked(numbered);
  const jumps = jumpLinks(numbered, alphabetical.length);
  const alsoOf = otherYears(appearances, list.year);
  const yearNav = (label: string, className: string) =>
    years.length > 1 && (
      <nav aria-label={label} className={`flex flex-wrap justify-center gap-4 text-base font-bold ${className}`}>
        {years.map(({ year, today }) =>
          year === list.year ? (
            <span key={year} aria-current="page" className="text-navy">{year}</span>
          ) : (
            // Stay in the today view where the other year has one.
            <a key={year} href={view === "today" && today ? `/${year}/today` : `/${year}`} className="text-ink underline hover:text-navy">{year}</a>
          ),
        )}
        <Link href="/artists" className="text-ink underline hover:text-navy">Returning artists</Link>
      </nav>
    );
  return (
    <SiteShell>
      <ScrollToHash />
      <main className="mx-auto w-full max-w-4xl px-4 pb-20 sm:px-6">
        <header className="pt-12 pb-12 text-center sm:pt-16">
          <p className="text-sm font-bold uppercase tracking-wider text-ink">
            <span className="border-b-2 border-navy">Albums of the year · {list.year}</span>
          </p>
          <h1 className="mx-auto mt-5 max-w-3xl text-4xl font-extrabold tracking-tight text-balance sm:text-6xl">
            {list.title}
          </h1>
          {toggle && (
            <nav aria-label="Version of this list" className="mt-6 flex justify-center">
              {(["then", "today"] as const).map((v) => {
                const style = "border-2 border-black px-4 py-2 text-base font-bold";
                const label = v === "then" ? "At the time" : "Today";
                return v === view ? (
                  <span key={v} aria-current="page" className={`${style} bg-black text-sky`}>{label}</span>
                ) : (
                  <a key={v} href={toggle[v]} className={`${style} text-ink hover:bg-navy hover:text-white`}>{label}</a>
                );
              })}
            </nav>
          )}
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
          {yearNav("Other years", "mt-8")}
          {jumps.length > 0 && (
            <nav aria-label="Jump to a part of the list" className="mt-6 flex flex-wrap justify-center gap-2 text-sm font-bold">
              {jumps.map(({ label, target }) => (
                <a key={label} href={target === null ? "#alphabetical" : `#${albumAnchor(target)}`} className="border-2 border-black px-3 py-1 tabular-nums hover:bg-navy hover:text-white">
                  {label}
                </a>
              ))}
            </nav>
          )}
        </header>

        <ol className="divide-y divide-black/15 border-t border-black/15">
          {top.map((e) => (
            <li key={e.id} id={albumAnchor(e.id)} className="grid gap-6 py-10 sm:grid-cols-[260px_1fr] sm:gap-8">
              <Cover e={e} />
              <Details e={e} move={moveOf(e)} also={alsoOf(e.artist)} />
            </li>
          ))}
        </ol>

        {rest.length > 0 && (
          <ol className="grid gap-x-8 gap-y-12 border-t border-black/15 pt-10 sm:grid-cols-2">
            {rest.map((e) => (
              <li key={e.id} id={albumAnchor(e.id)} className="min-w-0">
                <Cover e={e} compact />
                <div className="mt-5">
                  <Details e={e} compact move={moveOf(e)} also={alsoOf(e.artist)} />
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
                <li key={e.id} id={albumAnchor(e.id)} className="min-w-0">
                  <Cover e={e} compact />
                  <div className="mt-5">
                    <Details e={e} compact numbered={false} move={moveOf(e)} also={alsoOf(e.artist)} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {gone.length > 0 && (
          <section aria-labelledby="dropped" className="mt-14 border-t border-black/15 pt-10 text-center">
            <h2 id="dropped" className="text-2xl font-extrabold tracking-tight">No longer on the list</h2>
            <ul className="mx-auto mt-6 max-w-prose space-y-2 text-lg text-ink">
              {gone.map(({ entry, was }) => {
                const link = titleLink(entry);
                return (
                  <li key={entry.id}>
                    <span className="font-bold">{entry.artist}</span>,{" "}
                    {link ? (
                      <a href={link} {...newTabForBandcamp(link)} className="italic underline underline-offset-4 hover:text-navy">{entry.album}</a>
                    ) : (
                      <span className="italic">{entry.album}</span>
                    )}
                    {was !== null && <span className="text-ink/80"> (was #{was})</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <footer className="mt-14 border-t border-black/15 pt-10 text-center">
          {yearNav("More years", "")}
          <p className="mt-6">
            <a href="#top" className="text-base underline underline-offset-4 hover:text-navy">Back to the top</a>
          </p>
        </footer>
      </main>
    </SiteShell>
  );
}
