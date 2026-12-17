"use client";

// Today's view of a year: a second ranking over the same albums. Nothing here
// changes the list at the time, except the shared album fields in the editor.
import { useState } from "react";
import { formatLinks, parseLinks } from "@/lib/text";
import type { Entry, ListWithEntries } from "@/lib/types";
import { dropped, movement, movementLabel } from "@/lib/views";
import { AddAlbum, EntryRow, PlaceInput, SortableList, api, button, input, type RunFn } from "./shared";

type Props = { list: ListWithEntries; busy: boolean; run: RunFn; setList: (l: ListWithEntries) => void };

export function TodayList({ list, busy, run, setList }: Props) {
  if (!list.today_started) {
    return (
      <section className="space-y-3 rounded-lg border border-zinc-800 p-4">
        <p>
          No list for how you see {list.year} today yet. It starts as a copy of the list at the time ({list.ranked.length}{" "}
          albums), which stays as it is. Nothing is public until you publish it.
        </p>
        <button className={button} disabled={busy} onClick={() => run(() => api(`/api/admin/lists/${list.year}/today`, { method: "POST" }))}>
          Start today&apos;s list
        </button>
      </section>
    );
  }

  const place = (id: number, to: number | "off" | "later" | "dismissed" | "shortlist") =>
    run(() => api(`/api/admin/entries/${id}/today`, { method: "POST", body: { place: to } }));

  function onReorder(ids: number[]) {
    const byId = new Map<number, Entry>(list.today.map((e) => [e.id, e]));
    setList({ ...list, today: ids.map((id, i) => ({ ...byId.get(id)!, today_position: i + 1 })) });
    run(() => api(`/api/admin/lists/${list.year}/today/order`, { method: "POST", body: { ids } }));
  }

  const off = (entries: Entry[]) => entries.filter((e) => e.today_position === null);
  const addAt = (e: Entry) => (
    <PlaceInput key={list.today.length} label="Add at #" defaultValue={list.today.length + 1} current={null} busy={busy} onPlace={(n) => place(e.id, n)} />
  );
  const action = (e: Entry, to: "later" | "dismissed" | "shortlist", text: string, title?: string) => (
    <button className={button} disabled={busy} title={title} onClick={() => place(e.id, to)}>{text}</button>
  );
  const foundLater = (e: Entry) =>
    action(e, "later", "Found later", "Not a candidate at the time: move it to Discovered later");
  const pool: { title: string; entries: Entry[]; note?: (e: Entry) => string; actions: (e: Entry) => React.ReactNode }[] = [
    { title: "On the list at the time", entries: dropped(list).map((d) => d.entry), note: (e: Entry) => `was #${e.position}`, actions: addAt },
    { title: "Discovered later", entries: off(list.later), actions: (e: Entry) => <>{addAt(e)}{action(e, "dismissed", "Dismiss")}</> },
    { title: "Shortlisted at the time", entries: off(list.shortlist), actions: (e: Entry) => <>{addAt(e)}{foundLater(e)}</> },
    { title: "Dismissed at the time", entries: off(list.dismissed), actions: (e: Entry) => <>{addAt(e)}{foundLater(e)}</> },
    { title: "Dismissed later", entries: list.later_dismissed, actions: (e: Entry) => action(e, "shortlist", "Restore") },
  ];

  return (
    <>
      <TodaySettings list={list} busy={busy} run={run} />

      <section>
        <h2 className="text-lg font-semibold">
          Today&apos;s list <span className="text-zinc-500">({list.today.length})</span>
        </h2>
        <p className="mt-1 text-sm text-zinc-500">Drag to reorder (or focus the handle and use arrow keys), or type a position.</p>
        <SortableList entries={list.today} name={(e) => e.album} onReorder={onReorder} busy={busy} empty="Empty. Add albums from below.">
          {(e, i, handle) => {
            const move = movement(e, list);
            return (
              <EntryRow entry={e} view="today" rank={e.today_position} note={move ? movementLabel(move).text : undefined} busy={busy} run={run} handle={handle}>
                <button className={button} disabled={busy || i === 0} onClick={() => place(e.id, i)} aria-label="Move up">↑</button>
                <button className={button} disabled={busy || i === list.today.length - 1} onClick={() => place(e.id, i + 2)} aria-label="Move down">↓</button>
                <PlaceInput key={e.today_position} label="Move to #" defaultValue={e.today_position!} current={e.today_position} busy={busy} onPlace={(n) => place(e.id, n)} />
                <button className={button} disabled={busy} onClick={() => place(e.id, "off")}>Remove</button>
              </EntryRow>
            );
          }}
        </SortableList>
      </section>

      <AddAlbum year={list.year} view="today" busy={busy} run={run} />

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Not on today&apos;s list</h2>
        {pool.map(
          (group, i) =>
            group.entries.length > 0 && (
              // The first two groups are what you're likely after; the rest start closed.
              <details key={group.title} open={i < 2}>
                <summary className="cursor-pointer text-sm text-zinc-400">{group.title} ({group.entries.length})</summary>
                <ul className="mt-3 divide-y divide-zinc-800 border-y border-zinc-800">
                  {group.entries.map((e) => (
                    <li key={e.id}>
                      <EntryRow entry={e} view="today" rank={null} note={group.note?.(e)} busy={busy} run={run}>
                        {group.actions(e)}
                      </EntryRow>
                    </li>
                  ))}
                </ul>
              </details>
            ),
        )}
        {pool.every((g) => g.entries.length === 0) && <p className="text-sm text-zinc-500">Every album is on today&apos;s list.</p>}
      </section>
    </>
  );
}

function TodaySettings({ list, busy, run }: { list: ListWithEntries; busy: boolean; run: RunFn }) {
  const [intro, setIntro] = useState(list.today_intro);
  const [links, setLinks] = useState(formatLinks(list.today_links));
  const [after, setAfter] = useState(list.today_unranked_after === null ? "" : String(list.today_unranked_after));
  const afterValue = /^\d+$/.test(after.trim()) && Number(after) >= 1 ? Number(after) : null;
  const dirty = intro !== list.today_intro || links !== formatLinks(list.today_links) || afterValue !== list.today_unranked_after;
  const patch = (body: object) => run(() => api(`/api/admin/lists/${list.year}`, { method: "PATCH", body }));

  return (
    <section className="space-y-3 rounded-lg border border-zinc-800 p-4">
      <p className="text-sm text-zinc-500">The title is shared with the list at the time.</p>
      <label className="block">
        <span className="text-sm text-zinc-400">Intro for today (blank = the original intro)</span>
        <textarea className={`${input} min-h-24`} value={intro} onChange={(e) => setIntro(e.target.value)} />
      </label>
      <label className="block">
        <span className="text-sm text-zinc-400">Links for today, one per line: Label | https://… (blank = the original links)</span>
        <textarea className={`${input} min-h-16 font-mono text-sm`} value={links} onChange={(e) => setLinks(e.target.value)} />
      </label>
      <label className="block">
        <span className="text-sm text-zinc-400">Number only the first N albums; the rest are listed alphabetically by artist, without a number (blank numbers them all)</span>
        <input className={`${input} w-24`} inputMode="numeric" value={after} onChange={(e) => setAfter(e.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button className={button} disabled={busy || !dirty} onClick={() => patch({ today_intro: intro, today_links: parseLinks(links), today_unranked_after: afterValue })}>Save</button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={list.today_published} disabled={busy} onChange={(e) => patch({ today_published: e.target.checked })} />
          Publish today&apos;s list{" "}
          {!list.today_published
            ? "(draft: only you can see it, via Preview)"
            : list.published
              ? `(live at /${list.year}/today)`
              : "(shows once the list at the time is published too)"}
        </label>
      </div>
    </section>
  );
}
