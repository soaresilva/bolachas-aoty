"use client";

// The pieces both admin screens (the list at the time and today's) are made of.
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import { placeTarget } from "@/lib/order";
import type { SearchHit } from "@/lib/spotify";
import { linkSite } from "@/lib/text";
import type { Entry, View } from "@/lib/types";

export type RunFn = (fn: () => Promise<unknown>) => Promise<void>;

export async function api(path: string, init?: { method?: string; body?: unknown }) {
  const res = await fetch(path, {
    method: init?.method ?? "GET",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 401) {
    // Session expired mid-edit: a full load of the login page, dropping all client state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional hard navigation
    window.location.assign("/admin/login");
    throw new Error("logged out");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

export const button =
  "rounded-md border border-zinc-700 px-2.5 py-1 text-sm text-zinc-200 hover:border-zinc-400 disabled:opacity-40";
export const input =
  "w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 outline-none focus:border-zinc-400";

/** A drag-and-drop list. `onReorder` gets every id in the new order. */
export function SortableList({
  entries,
  onReorder,
  empty,
  children,
}: {
  entries: Entry[];
  onReorder: (ids: number[]) => void;
  empty: string;
  children: (entry: Entry, index: number, handle: React.ReactNode) => React.ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = entries.map((e) => e.id);

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    onReorder(arrayMove(ids, ids.indexOf(Number(active.id)), ids.indexOf(Number(over.id))));
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol className="mt-4 divide-y divide-zinc-800 border-y border-zinc-800">
          {entries.map((e, i) => (
            <SortableRow key={e.id} entry={e}>
              {(handle) => children(e, i, handle)}
            </SortableRow>
          ))}
          {entries.length === 0 && <li className="py-4 text-sm text-zinc-500">{empty}</li>}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({ entry, children }: { entry: Entry; children: (handle: React.ReactNode) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? "relative z-10 bg-zinc-900 shadow-xl" : undefined}
    >
      {children(
        <button
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          className="cursor-grab touch-none px-1 text-zinc-500 hover:text-zinc-200"
          aria-label={`Drag ${entry.album}`}
        >
          ⠿
        </button>,
      )}
    </li>
  );
}

export function PlaceInput({
  label,
  defaultValue,
  current,
  busy,
  onPlace,
}: {
  label: string;
  defaultValue: number;
  /** The entry's rank now, or null for a shortlist entry (any position is a change). */
  current: number | null;
  busy: boolean;
  onPlace: (n: number) => void;
}) {
  // Callers key this on the entry's current position, so a move resets it.
  const [value, setValue] = useState(String(defaultValue));
  const submit = () => {
    const n = placeTarget(value, current);
    if (n !== null) onPlace(n);
  };
  return (
    <form
      className="flex items-center gap-1 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <span className="text-zinc-500">{label}</span>
      <input
        type="number"
        min={1}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-14 rounded-md border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-zinc-100"
      />
      <button className={button} disabled={busy}>Go</button>
    </form>
  );
}

/** "2 Mar 2025": a day is enough, and the same on every device. */
export function lastPlayed(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function EntryRow({
  entry,
  busy,
  run,
  handle,
  children,
  view = "then",
  rank = entry.position,
  note,
}: {
  entry: Entry;
  busy: boolean;
  run: RunFn;
  handle?: React.ReactNode;
  children: React.ReactNode;
  view?: View;
  /** The position shown, in whichever list the row belongs to. */
  rank?: number | null;
  /** Extra line under the album, e.g. how it moved. */
  note?: string;
}) {
  const [open, setOpen] = useState(false);
  const picks = entry.picks.map((id) => entry.tracks.find((t) => t.id === id)?.name).filter(Boolean);
  return (
    <div className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        {handle}
        {rank !== null && <span className="w-8 text-right font-mono text-lg tabular-nums text-zinc-500">{rank}</span>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={entry.cover_url} alt="" width={56} height={56} className="size-14 rounded-sm bg-zinc-800 object-cover" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{entry.artist} · <span className="italic">{entry.album}</span></p>
          <p className="truncate text-sm text-zinc-500">
            {[
              entry.label,
              entry.release_date,
              entry.listens != null ? `${entry.listens.toFixed(1)} listens · ${entry.scrobbles} scrobbles` : null,
              entry.last_played ? `last played ${lastPlayed(entry.last_played)}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="truncate text-xs text-zinc-500">
            {picks.length ? `▶ ${picks.join(" · ")}` : "no key tracks"}
            {entry.blurb ? " · has text" : ""}
            {view === "today" && entry.today_note ? " · has today's note" : ""}
            {note ? ` · ${note}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {children}
          <button className={button} onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Close" : "Edit"}</button>
        </div>
      </div>
      {open && <EntryEditor entry={entry} view={view} busy={busy} run={run} onDone={() => setOpen(false)} />}
    </div>
  );
}

function EntryEditor({ entry, view, busy, run, onDone }: { entry: Entry; view: View; busy: boolean; run: RunFn; onDone: () => void }) {
  const [label, setLabel] = useState(entry.label);
  const [blurb, setBlurb] = useState(entry.blurb);
  const [bandcamp, setBandcamp] = useState(entry.bandcamp_url);
  const [todayNote, setTodayNote] = useState(entry.today_note);
  const [pick1, setPick1] = useState(entry.picks[0] ?? "");
  const [pick2, setPick2] = useState(entry.picks[1] ?? "");
  const picks = [pick1, pick2].filter(Boolean);
  const duplicate = pick1 !== "" && pick1 === pick2;

  const save = () =>
    run(async () => {
      await api(`/api/admin/entries/${entry.id}`, {
        method: "PATCH",
        body: { label, blurb, picks, bandcamp_url: bandcamp.trim(), ...(view === "today" && { today_note: todayNote }) },
      });
      onDone();
    });

  const trackSelect = (value: string, set: (v: string) => void, name: string) => (
    <label className="block">
      <span className="text-sm text-zinc-400">{name}</span>
      <select className={input} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">(none)</option>
        {entry.tracks.map((t) => (
          <option key={t.id} value={t.id}>
            {t.track_number}. {t.name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="mt-3 grid gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-4 sm:grid-cols-2">
      {view === "today" && (
        <>
          <label className="block sm:col-span-2">
            <span className="text-sm text-zinc-400">Today&apos;s note (blank = the today view shows the text below)</span>
            <textarea className={`${input} min-h-32`} value={todayNote} onChange={(e) => setTodayNote(e.target.value)} />
          </label>
          <p className="text-sm text-amber-400 sm:col-span-2">Everything below applies to both views.</p>
        </>
      )}
      <label className="block sm:col-span-2">
        <span className="text-sm text-zinc-400">Label</span>
        <input className={input} value={label} onChange={(e) => setLabel(e.target.value)} />
      </label>
      <label className="block sm:col-span-2">
        <span className="text-sm text-zinc-400">Bandcamp page (the album title links to it)</span>
        <input className={input} type="url" placeholder="https://artist.bandcamp.com/album/title" value={bandcamp} onChange={(e) => setBandcamp(e.target.value)} />
      </label>
      {trackSelect(pick1, setPick1, "Key track 1")}
      {trackSelect(pick2, setPick2, "Key track 2")}
      <label className="block sm:col-span-2">
        <span className="text-sm text-zinc-400">Text (blank line = new paragraph)</span>
        <textarea className={`${input} min-h-32`} value={blurb} onChange={(e) => setBlurb(e.target.value)} />
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className={button} disabled={busy || duplicate} onClick={save}>Save</button>
        {duplicate && <span className="text-sm text-amber-400">Pick two different tracks.</span>}
        <a className="text-sm text-zinc-500 underline" href={entry.spotify_url} target="_blank" rel="noreferrer">Open on {linkSite(entry.spotify_url)}</a>
      </div>
    </div>
  );
}

export function AddAlbum({ year, view = "then", busy, run }: { year: number; view?: View; busy: boolean; run: RunFn }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true);
    setError(null);
    try {
      setHits((await api(`/api/admin/spotify/search?year=${year}&q=${encodeURIComponent(q)}`)).hits);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSearching(false);
    }
  }

  return (
    <section>
      <h2 className="text-lg font-semibold">Add an album</h2>
      <p className="mt-1 text-sm text-zinc-500">
        Searches albums released in {year}, no singles or EPs. A pasted Spotify link finds any release.
      </p>
      <form onSubmit={search} className="mt-3 flex gap-2">
        <input className={input} placeholder="Artist and/or album, or a Spotify album link" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className={button} disabled={searching || !q.trim()}>Search</button>
      </form>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      {hits && (
        <ul className="mt-3 divide-y divide-zinc-800 border-y border-zinc-800">
          {hits.map((h) => (
            <li key={h.id} className="flex items-center gap-3 py-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={h.image} alt="" width={40} height={40} className="size-10 rounded-sm bg-zinc-800 object-cover" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate">{h.artist} · <span className="italic">{h.name}</span></p>
                <p className="text-zinc-500">{h.album_type} · {h.release_date}</p>
              </div>
              <button
                className={button}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const added: Entry = await api(`/api/admin/lists/${year}/entries`, { method: "POST", body: { spotify_album_id: h.id, view } });
                    if (view === "today" && added.today_position !== null) {
                      throw new Error(`${added.album} is already on today's list at #${added.today_position}`);
                    }
                    setHits(null);
                    setQ("");
                  })
                }
              >
                {view === "today" ? "Add to candidates" : "Add to shortlist"}
              </button>
            </li>
          ))}
          {hits.length === 0 && <li className="py-3 text-sm text-zinc-500">No {year} albums found.</li>}
        </ul>
      )}
    </section>
  );
}
