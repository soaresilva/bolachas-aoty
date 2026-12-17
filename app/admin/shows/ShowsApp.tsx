"use client";

// The year's live shows: the same list / shortlist / dismissed flow as the
// albums, with shows imported from setlist.fm (or added by hand) and a
// rating out of 10 on each.
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { byDay, festivalDay, festivalNames, festivalNeighbours } from "@/lib/shows";
import { showDateParts, showPlace } from "@/lib/text";
import type { Show, ShowYear } from "@/lib/types";
import { PlaceInput, SortableList, api, button, input, useAdminData, type RunFn } from "../shared";

type Place = number | "shortlist" | "dismissed";
type ImportBatch = { created: number; updated: number; years: number[]; skipped: number; next: number | null; total: number };

export function ShowsApp({ year, years }: { year: number; years: number[] }) {
  const { data, setData, error, busy, run } = useAdminData<ShowYear>(`/api/admin/shows/years/${year}`);
  const [notice, setNotice] = useState<string | null>(null);

  if (!data) return <p className="p-6 text-zinc-500">{error ?? "Loading…"}</p>;

  const place = (id: number, to: Place) =>
    run(() => api(`/api/admin/shows/${id}/place`, { method: "POST", body: { place: to } }));

  function onReorder(ids: number[]) {
    const byId = new Map<number, Show>(data!.ranked.map((s) => [s.id, s]));
    setData({ ...data!, ranked: ids.map((id, i) => ({ ...byId.get(id)!, position: i + 1 })) });
    run(() => api(`/api/admin/shows/years/${year}/order`, { method: "POST", body: { ids } }));
  }

  const importAll = () =>
    run(async () => {
      // A batch of pages per request, until setlist.fm has no more. Each
      // batch is saved as it comes, so stopping halfway loses nothing.
      const sum = { created: 0, updated: 0, skipped: 0, years: new Set<number>() };
      let page: number | null = 1;
      while (page !== null) {
        if (page > 1) await new Promise((resolve) => setTimeout(resolve, 600)); // setlist.fm: 2 requests a second
        const r: ImportBatch = await api("/api/admin/shows/import", { method: "POST", body: { page } });
        sum.created += r.created;
        sum.updated += r.updated;
        sum.skipped += r.skipped;
        r.years.forEach((y) => sum.years.add(y));
        page = r.next;
        const years = [...sum.years].sort((a, b) => a - b);
        const span = years.length ? ` (${years[0]}${years.length > 1 ? `–${years[years.length - 1]}` : ""})` : "";
        setNotice(
          `${page === null ? "Imported" : "Importing…"} ${sum.created + sum.updated} of ${r.total} shows${span}: ${sum.created} new, ${sum.updated} already here.` +
            (sum.skipped ? ` ${sum.skipped} without a full date were left out.` : "") +
            (page === null && sum.created ? " Reload to see new years in the links above." : ""),
        );
      }
    });

  const rated = data.ranked.filter((s) => s.rating !== null).length;
  // Every show of the year: where an editor looks for the rest of a festival.
  const all = [...data.ranked, ...data.shortlist, ...data.dismissed];

  return (
    // No scroll anchoring: a rating re-sorts the shortlist, and the browser
    // would scroll along with the rated show to its new place. The page
    // stays put instead, so the next show to rate is where it was.
    <main className="mx-auto max-w-5xl space-y-10 px-4 py-8 pb-32 [overflow-anchor:none]">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
          Bolachas · admin · shows ·{" "}
          {years.map((y) =>
            y === year ? (
              <span key={y} className="mx-1 text-zinc-100">{y}</span>
            ) : (
              <Link key={y} href={`/admin/shows?year=${y}`} className="mx-1 underline hover:text-zinc-200">{y}</Link>
            ),
          )}
        </p>
        <nav className="flex flex-wrap gap-2 text-sm">
          <Link className={button} href={`/admin?year=${year}`}>Albums</Link>
          <form method="post" action="/api/auth/logout">
            <button className={button}>Log out</button>
          </form>
        </nav>
      </header>

      <section className="space-y-2 rounded-lg border border-zinc-800 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <button className={button} disabled={busy} onClick={importAll}>Import from setlist.fm</button>
          <p className="text-sm text-zinc-500">
            Every show you marked as attended, each in the year of its date. Re-importing keeps your order, ratings, festivals and stages.
          </p>
        </div>
        {notice && <p role="status" className="text-sm text-emerald-400">{notice}</p>}
      </section>

      {error && (
        <p role="alert" className="rounded-md border border-red-800 bg-red-950 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      <section>
        <h2 className="text-lg font-semibold">
          Shows of {year} <span className="text-zinc-500">({data.ranked.length})</span>
        </h2>
        <p className="mt-1 text-sm text-zinc-500">
          Drag to reorder (or focus the handle and use arrow keys), or type a position.
          {data.ranked.length > 0 && <> Rated: <span className={rated === data.ranked.length ? "text-emerald-400" : "text-zinc-100"}>{rated} of {data.ranked.length}</span>.</>}
        </p>
        <SortableList entries={data.ranked} name={(s) => s.artist} onReorder={onReorder} busy={busy} empty="Nothing ranked yet. Add shows from the shortlist below.">
          {(s, i, handle) => (
            <ShowRow show={s} all={all} busy={busy} run={run} handle={handle}>
              <button className={button} disabled={busy || i === 0} onClick={() => place(s.id, i)} aria-label="Move up">↑</button>
              <button className={button} disabled={busy || i === data.ranked.length - 1} onClick={() => place(s.id, i + 2)} aria-label="Move down">↓</button>
              <PlaceInput key={s.position} label="Move to #" defaultValue={s.position!} current={s.position} busy={busy} onPlace={(n) => place(s.id, n)} />
              <button className={button} disabled={busy} onClick={() => place(s.id, "shortlist")}>To shortlist</button>
            </ShowRow>
          )}
        </SortableList>
      </section>

      <AddShow year={year} all={all} busy={busy} run={run} onAdded={(s) => setNotice(s.year === year ? `Added ${s.artist} to the shortlist.` : `Added ${s.artist} to the ${s.year} shortlist.`)} />

      <section>
        <h2 className="text-lg font-semibold">
          Shortlist <span className="text-zinc-500">({data.shortlist.length})</span>
        </h2>
        <p className="mt-1 text-sm text-zinc-500">Every other show of {year}, best rated first, then by date.</p>
        <ul className="mt-4 divide-y divide-zinc-800 border-y border-zinc-800">
          {data.shortlist.map((s) => (
            <li key={s.id}>
              <ShowRow show={s} all={all} busy={busy} run={run}>
                <PlaceInput key={data.ranked.length} label="Add at #" defaultValue={data.ranked.length + 1} current={null} busy={busy} onPlace={(n) => place(s.id, n)} />
                <button className={button} disabled={busy} onClick={() => place(s.id, "dismissed")}>Dismiss</button>
              </ShowRow>
            </li>
          ))}
          {data.shortlist.length === 0 && <li className="py-4 text-sm text-zinc-500">Empty.</li>}
        </ul>
      </section>

      {data.dismissed.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-zinc-400">Dismissed ({data.dismissed.length})</summary>
          <ul className="mt-3 divide-y divide-zinc-800 border-y border-zinc-800">
            {data.dismissed.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="text-zinc-400">{s.artist} · {s.event_date} · {s.venue}</span>
                <button className={button} disabled={busy} onClick={() => place(s.id, "shortlist")}>Restore</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </main>
  );
}

function ShowDate({ date }: { date: string }) {
  const { month, day, year } = showDateParts(date);
  return (
    <time dateTime={date} className="flex w-12 shrink-0 flex-col items-center border-r border-zinc-700 pr-3 leading-none">
      <span className="text-xs uppercase text-zinc-400">{month}</span>
      <span className="text-xl font-semibold tabular-nums">{day}</span>
      <span className="text-xs text-zinc-500">{year}</span>
    </time>
  );
}

function ShowRow({
  show,
  all,
  busy,
  run,
  handle,
  children,
}: {
  show: Show;
  all: Show[];
  busy: boolean;
  run: RunFn;
  handle?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const festival = [show.festival, show.stage].filter(Boolean).join(" · ");
  return (
    <div className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        {handle}
        {show.position !== null && <span className="w-8 text-right font-mono text-lg tabular-nums text-zinc-500">{show.position}</span>}
        <ShowDate date={show.event_date} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">
            {show.setlist_url ? (
              <a href={show.setlist_url} target="_blank" rel="noreferrer" className="hover:underline" title="Open the setlist on setlist.fm">{show.artist}</a>
            ) : (
              show.artist
            )}
          </p>
          <p className="truncate text-sm text-zinc-500">{showPlace(show) || "no venue"}</p>
          {festival && <p className="truncate text-xs text-zinc-400">{festival}</p>}
        </div>
        <Rating show={show} run={run} />
        <div className="flex flex-wrap items-center gap-2">
          {children}
          <button className={button} onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Close" : "Edit"}</button>
        </div>
      </div>
      {open && <ShowEditor show={show} all={all} busy={busy} run={run} onDone={() => setOpen(false)} />}
    </div>
  );
}

/** A 0–10 slider that saves once you let go (or stop pressing arrow keys).
 * An unrated show sits dimmed at 5 until it gets a rating. */
function Rating({ show, run }: { show: Show; run: RunFn }) {
  const [value, setValue] = useState(show.rating);
  // Follows the saved rating after a reload without remounting (which would drop keyboard focus).
  const [saved, setSaved] = useState(show.rating);
  if (saved !== show.rating) {
    setSaved(show.rating);
    setValue(show.rating);
  }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const save = (rating: number | null) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (rating !== show.rating) run(() => api(`/api/admin/shows/${show.id}`, { method: "PATCH", body: { rating } }));
  };

  return (
    <div className="flex items-center gap-2">
      <input
        type="range"
        min={0}
        max={10}
        step={1}
        value={value ?? 5}
        aria-label={`Rating for ${show.artist}`}
        aria-valuetext={value === null ? "not rated" : `${value} out of 10`}
        className={`w-28 accent-emerald-400 ${value === null ? "opacity-30" : ""}`}
        onChange={(e) => {
          const rating = Number(e.target.value);
          setValue(rating);
          // Keyboard and fine drags settle here; a pointer release saves at once.
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => save(rating), 700);
        }}
        // Also catches a click on the dimmed thumb, which changes nothing.
        onPointerUp={(e) => save(Number(e.currentTarget.value))}
      />
      <span className={`w-11 text-right tabular-nums ${value === null ? "text-zinc-600" : "text-zinc-100"}`}>
        {value === null ? "–/10" : `${value}/10`}
      </span>
      <button
        className={`text-zinc-500 hover:text-zinc-200 ${value === null ? "invisible" : ""}`}
        aria-label={`Clear the rating for ${show.artist}`}
        title="Clear the rating"
        onClick={() => {
          setValue(null);
          save(null);
        }}
      >
        ×
      </button>
    </div>
  );
}

function ShowEditor({ show, all, busy, run, onDone }: { show: Show; all: Show[]; busy: boolean; run: RunFn; onDone: () => void }) {
  const [fields, setFields] = useState({
    festival: show.festival, stage: show.stage, artist: show.artist, event_date: show.event_date,
    venue: show.venue, city: show.city, country: show.country, setlist_url: show.setlist_url,
  });
  const byHand = show.setlist_id === null;
  const set = (k: keyof typeof fields) => (e: React.ChangeEvent<HTMLInputElement>) => setFields({ ...fields, [k]: e.target.value });
  const near = festivalNeighbours(show, all);
  // Starts with the shows that day that have no festival yet (or this one's already).
  const [also, setAlso] = useState(
    () => new Set(near.filter((s) => s.event_date === show.event_date && (!s.festival || s.festival === show.festival)).map((s) => s.id)),
  );
  const festival = fields.festival.trim();
  // Shows that already have the festival need nothing.
  const others = festival ? near.filter((s) => also.has(s.id) && s.festival !== festival).map((s) => s.id) : [];

  const save = () =>
    run(async () => {
      const body = byHand ? { ...fields, setlist_url: fields.setlist_url.trim() } : { festival: fields.festival, stage: fields.stage };
      await api(`/api/admin/shows/${show.id}`, { method: "PATCH", body });
      if (others.length) await api("/api/admin/shows/festival", { method: "POST", body: { ids: others, festival } });
      onDone();
    });

  return (
    <div className="mt-3 grid gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-4 sm:grid-cols-2">
      <ShowFields fields={fields} set={set} only={byHand ? undefined : ["festival", "stage"]} festivals={festivalNames(all)} />
      {festival && near.length > 0 && <SameFestival show={show} near={near} festival={festival} also={also} setAlso={setAlso} />}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button className={button} disabled={busy || !fields.artist.trim() || !fields.event_date} onClick={save}>
          {others.length ? `Save, and set the festival on ${others.length} more` : "Save"}
        </button>
        {!byHand && (
          <span className="text-sm text-zinc-500">
            Artist, date and venue come from setlist.fm: correct them{" "}
            <a className="underline" href={show.setlist_url} target="_blank" rel="noreferrer">there</a> and import again.
          </span>
        )}
      </div>
    </div>
  );
}

/** The other shows in the city around this one's date, to give the same
 * festival in one go: a checkbox per show, and one per day for all of it. */
function SameFestival({
  show,
  near,
  festival,
  also,
  setAlso,
}: {
  show: Show;
  near: Show[];
  festival: string;
  also: Set<number>;
  setAlso: (ids: Set<number>) => void;
}) {
  const toggle = (ids: number[], on: boolean) => {
    const next = new Set(also);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    setAlso(next);
  };
  return (
    <fieldset className="space-y-3 rounded-md border border-zinc-800 p-3 sm:col-span-2">
      <legend className="px-1 text-sm text-zinc-400">
        Also set “{festival}” on other shows in {show.city}, {festivalDay(near[0].event_date)} to {festivalDay(near[near.length - 1].event_date)}
      </legend>
      {byDay(near).map(([date, shows]) => {
        const ids = shows.filter((s) => s.festival !== festival).map((s) => s.id);
        const allOn = ids.every((id) => also.has(id));
        return (
          <div key={date}>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={allOn} disabled={ids.length === 0} onChange={() => toggle(ids, !allOn)} />
              {festivalDay(date)}
              {date === show.event_date && <span className="font-normal text-zinc-500">(this show&apos;s day)</span>}
              <span className="font-normal text-zinc-500">· {shows.length} {shows.length === 1 ? "show" : "shows"}</span>
            </label>
            <ul className="mt-1 ml-6 space-y-0.5">
              {shows.map((s) => (
                <li key={s.id}>
                  <label className="flex items-baseline gap-2 text-sm">
                    {s.festival === festival ? (
                      <input type="checkbox" checked disabled aria-label={`${s.artist} already has it`} />
                    ) : (
                      <input type="checkbox" checked={also.has(s.id)} onChange={(e) => toggle([s.id], e.target.checked)} />
                    )}
                    <span>
                      {s.artist} <span className="text-zinc-500">· {s.venue || "no venue"}</span>
                      {s.festival && s.festival !== festival && <span className="text-amber-400"> · now {s.festival}</span>}
                      {s.festival === festival && <span className="text-emerald-400"> · already</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </fieldset>
  );
}

type Fields = { artist: string; event_date: string; venue: string; city: string; country: string; festival: string; stage: string; setlist_url: string };

const FIELD_LABELS: [keyof Fields, string, string?][] = [
  ["artist", "Artist"],
  ["event_date", "Date", "date"],
  ["venue", "Venue"],
  ["city", "City"],
  ["country", "Country"],
  ["festival", "Festival (blank if it wasn't one)"],
  ["stage", "Stage"],
  ["setlist_url", "setlist.fm page", "url"],
];

function ShowFields({
  fields,
  set,
  only,
  festivals = [],
}: {
  fields: Fields;
  set: (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement>) => void;
  only?: (keyof Fields)[];
  /** Festival names already used, offered as you type one. */
  festivals?: string[];
}) {
  const listId = useId();
  return (
    <>
      {FIELD_LABELS.filter(([k]) => !only || only.includes(k)).map(([k, label, type]) => (
        <label key={k} className="block">
          <span className="text-sm text-zinc-400">{label}</span>
          <input
            className={input}
            type={type ?? "text"}
            value={fields[k]}
            onChange={set(k)}
            list={k === "festival" && festivals.length ? listId : undefined}
            placeholder={k === "setlist_url" ? "https://www.setlist.fm/setlist/…" : undefined}
          />
        </label>
      ))}
      {festivals.length > 0 && (
        <datalist id={listId}>
          {festivals.map((f) => <option key={f} value={f} />)}
        </datalist>
      )}
    </>
  );
}

const EMPTY: Fields = { artist: "", event_date: "", venue: "", city: "", country: "", festival: "", stage: "", setlist_url: "" };

function AddShow({ year, all, busy, run, onAdded }: { year: number; all: Show[]; busy: boolean; run: RunFn; onAdded: (s: Show) => void }) {
  const [fields, setFields] = useState(EMPTY);
  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement>) => setFields({ ...fields, [k]: e.target.value });
  return (
    <details>
      <summary className="cursor-pointer text-lg font-semibold">Add a show</summary>
      <p className="mt-1 text-sm text-zinc-500">For a show that isn&apos;t on setlist.fm. It goes to the shortlist of its date&apos;s year (this page shows {year}).</p>
      <form
        className="mt-3 grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const added: Show = await api("/api/admin/shows", { method: "POST", body: { ...fields, setlist_url: fields.setlist_url.trim() } });
            setFields(EMPTY);
            onAdded(added);
          });
        }}
      >
        <ShowFields fields={fields} set={set} festivals={festivalNames(all)} />
        <div className="sm:col-span-2">
          <button className={button} disabled={busy || !fields.artist.trim() || !fields.event_date}>Add to the shortlist</button>
        </div>
      </form>
    </details>
  );
}
