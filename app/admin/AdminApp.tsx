"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { matchesFilter, writingProgress, type Filter } from "@/lib/progress";
import { formatLinks, parseLinks } from "@/lib/text";
import type { Entry, ListWithEntries, View } from "@/lib/types";
import { AddAlbum, EntryRow, PlaceInput, SortableList, api, button, input, type RunFn } from "./shared";
import { TodayList } from "./TodayList";

type Place = number | "shortlist" | "dismissed";

export function AdminApp({ year, view, years }: { year: number; view: View; years: number[] }) {
  const [list, setList] = useState<ListWithEntries | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setList(await api(`/api/admin/lists/${year}`));
  }, [year]);

  useEffect(() => {
    let current = true;
    api(`/api/admin/lists/${year}`)
      .then((data) => current && setList(data))
      .catch((e) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [year]);

  /** Runs a change, then reloads the list from the server (the source of truth). */
  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        await load().catch((e) => setError(e.message));
        setBusy(false);
      }
    },
    [load],
  );

  const place = (id: number, to: Place) =>
    run(() => api(`/api/admin/entries/${id}/place`, { method: "POST", body: { place: to } }));

  if (!list) {
    return <p className="p-6 text-zinc-500">{error ?? "Loading…"}</p>;
  }

  const today = view === "today";
  const publicNow = list.published && (!today || list.today_published);

  return (
    <main className="mx-auto max-w-5xl space-y-10 px-4 py-8 pb-32">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
          Bolachas · admin ·{" "}
          {years.map((y) =>
            y === year ? (
              <span key={y} className="mx-1 text-zinc-100">{y}</span>
            ) : (
              <Link key={y} href={`/admin?year=${y}&view=${view}`} className="mx-1 underline hover:text-zinc-200">{y}</Link>
            ),
          )}
        </p>
        <nav className="flex flex-wrap gap-2 text-sm">
          <Link className={button} href={`/admin/preview?year=${year}&view=${view}`}>Preview</Link>
          {publicNow && <Link className={button} href={today ? `/${year}/today` : `/${year}`}>Public page</Link>}
          {(!today || list.today_started) && (
            <a className={button} href={`/api/admin/lists/${year}/export?view=${view}`}>Export for WordPress</a>
          )}
          <form method="post" action="/api/auth/logout">
            <button className={button}>Log out</button>
          </form>
        </nav>
      </header>

      <nav aria-label="Version of the list" className="flex gap-2">
        {(["then", "today"] as const).map((v) => (
          <Link
            key={v}
            href={`/admin?year=${year}&view=${v}`}
            aria-current={v === view ? "page" : undefined}
            className={v === view ? "rounded-md bg-zinc-100 px-3 py-1.5 text-sm font-medium text-black" : button}
          >
            {v === "then" ? "At the time" : "Today"}
          </Link>
        ))}
      </nav>

      {error && (
        <p role="alert" className="rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      {today ? (
        <TodayList list={list} busy={busy} run={run} setList={setList} />
      ) : (
        <>
          <ListSettings list={list} busy={busy} run={run} />

          <section>
            <h2 className="text-lg font-semibold">
              The list <span className="text-zinc-500">({list.ranked.length})</span>
            </h2>
            <p className="mt-1 text-sm text-zinc-500">Drag to reorder (or focus the handle and use arrow keys), or type a position.</p>
            <RankedList list={list} busy={busy} run={run} place={place} setList={setList} />
          </section>

          <AddAlbum year={year} busy={busy} run={run} />

          <section>
            <h2 className="text-lg font-semibold">
              Shortlist <span className="text-zinc-500">({list.shortlist.length})</span>
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              Candidates by full-album listens in {year} (scrobbles ÷ tracks). Imported with <code>aoty_seed.py --push</code>.
            </p>
            <ul className="mt-4 divide-y divide-zinc-800 border-y border-zinc-800">
              {list.shortlist.map((e) => (
                <li key={e.id}>
                  <EntryRow entry={e} busy={busy} run={run}>
                    <PlaceInput key={list.ranked.length} label="Add at #" defaultValue={list.ranked.length + 1} current={null} busy={busy} onPlace={(n) => place(e.id, n)} />
                    <button className={button} disabled={busy} onClick={() => place(e.id, "dismissed")}>Dismiss</button>
                  </EntryRow>
                </li>
              ))}
              {list.shortlist.length === 0 && <li className="py-4 text-sm text-zinc-500">Empty.</li>}
            </ul>
          </section>

          {list.dismissed.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm text-zinc-400">Dismissed ({list.dismissed.length})</summary>
              <ul className="mt-3 divide-y divide-zinc-800 border-y border-zinc-800">
                {list.dismissed.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="text-zinc-400">{e.artist} · {e.album}</span>
                    <button className={button} disabled={busy} onClick={() => place(e.id, "shortlist")}>Restore</button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </main>
  );
}

function Progress({ entries }: { entries: Entry[] }) {
  return (
    <dl aria-label="Writing progress" className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
      {writingProgress(entries).map(({ label, done, of }) => (
        <div key={label} className="flex gap-1.5">
          <dt className="text-zinc-500">With {label}</dt>
          <dd className={`tabular-nums ${done === of ? "text-emerald-400" : "text-zinc-100"}`}>{done} of {of}</dd>
        </div>
      ))}
    </dl>
  );
}

function ListSettings({ list, busy, run }: { list: ListWithEntries; busy: boolean; run: RunFn }) {
  const [title, setTitle] = useState(list.title);
  const [intro, setIntro] = useState(list.intro);
  const [links, setLinks] = useState(formatLinks(list.links));
  const [after, setAfter] = useState(list.unranked_after === null ? "" : String(list.unranked_after));
  const afterValue = /^\d+$/.test(after.trim()) && Number(after) >= 1 ? Number(after) : null;
  const dirty =
    title !== list.title || intro !== list.intro || links !== formatLinks(list.links) || afterValue !== list.unranked_after;
  const patch = (body: object) => run(() => api(`/api/admin/lists/${list.year}`, { method: "PATCH", body }));

  return (
    <section className="space-y-3 rounded-lg border border-zinc-800 p-4">
      <label className="block">
        <span className="text-sm text-zinc-400">Title</span>
        <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="block">
        <span className="text-sm text-zinc-400">Intro (blank line = new paragraph)</span>
        <textarea className={`${input} min-h-24`} value={intro} onChange={(e) => setIntro(e.target.value)} />
      </label>
      <label className="block">
        <span className="text-sm text-zinc-400">Links under the intro, one per line: Label | https://… (e.g. the year&apos;s playlists)</span>
        <textarea className={`${input} min-h-16 font-mono text-sm`} value={links} onChange={(e) => setLinks(e.target.value)} />
      </label>
      <label className="block">
        <span className="text-sm text-zinc-400">Number only the first N albums; the rest are listed alphabetically by artist, without a number (blank numbers them all)</span>
        <input className={`${input} w-24`} inputMode="numeric" value={after} onChange={(e) => setAfter(e.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button className={button} disabled={busy || !dirty} onClick={() => patch({ title, intro, links: parseLinks(links), unranked_after: afterValue })}>Save</button>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={list.published}
            disabled={busy}
            onChange={(e) => patch({ published: e.target.checked })}
          />
          Published {list.published ? `(live at /${list.year})` : "(draft: only you can see it, via Preview)"}
        </label>
      </div>
    </section>
  );
}

function RankedList({
  list,
  busy,
  run,
  place,
  setList,
}: {
  list: ListWithEntries;
  busy: boolean;
  run: RunFn;
  place: (id: number, to: Place) => Promise<void>;
  setList: (l: ListWithEntries) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const shown = list.ranked.filter((e) => matchesFilter(e, filter));

  function onReorder(ids: number[]) {
    // Show the new order right away; the reload after the save confirms it.
    const byId = new Map<number, Entry>(list.ranked.map((e) => [e.id, e]));
    setList({ ...list, ranked: ids.map((id, i) => ({ ...byId.get(id)!, position: i + 1 })) });
    run(() => api(`/api/admin/lists/${list.year}/order`, { method: "POST", body: { ids } }));
  }

  const moves = (e: Entry) => (
    <>
      <PlaceInput key={e.position} label="Move to #" defaultValue={e.position!} current={e.position} busy={busy} onPlace={(n) => place(e.id, n)} />
      <button className={button} disabled={busy} onClick={() => place(e.id, "shortlist")}>To shortlist</button>
    </>
  );

  return (
    <>
      {list.ranked.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <Progress entries={list.ranked} />
          <label className="flex items-center gap-2 text-sm text-zinc-500">
            Show
            <select className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-100" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
              <option value="all">all albums</option>
              <option value="any">only what&apos;s missing something</option>
              <option value="text">missing text</option>
              <option value="picks">missing key tracks</option>
              <option value="bandcamp">missing a Bandcamp page</option>
            </select>
          </label>
        </div>
      )}
      {filter === "all" ? (
        <SortableList entries={list.ranked} onReorder={onReorder} empty="Nothing ranked yet. Add albums from the shortlist below.">
          {(e, i, handle) => (
            <EntryRow entry={e} busy={busy} run={run} handle={handle}>
              <button className={button} disabled={busy || i === 0} onClick={() => place(e.id, i)} aria-label="Move up">↑</button>
              <button className={button} disabled={busy || i === list.ranked.length - 1} onClick={() => place(e.id, i + 2)} aria-label="Move down">↓</button>
              {moves(e)}
            </EntryRow>
          )}
        </SortableList>
      ) : (
        // No dragging or up/down here: with rows hidden, "up one" has no visible meaning.
        <>
          <p className="mt-3 text-sm text-zinc-500" role="status">
            Showing {shown.length} of {list.ranked.length}. Show all albums to drag them.
          </p>
          <ol className="mt-2 divide-y divide-zinc-800 border-y border-zinc-800">
            {shown.map((e) => (
              <li key={e.id}>
                <EntryRow entry={e} busy={busy} run={run}>{moves(e)}</EntryRow>
              </li>
            ))}
            {shown.length === 0 && <li className="py-4 text-sm text-zinc-500">Nothing missing here.</li>}
          </ol>
        </>
      )}
    </>
  );
}
