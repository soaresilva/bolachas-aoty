export type Track = { id: string; name: string; track_number: number; duration_ms: number };

export type Status = "ranked" | "shortlist" | "dismissed";

export type Entry = {
  id: number;
  status: Status;
  position: number | null;
  spotify_album_id: string;
  artist: string;
  album: string;
  label: string;
  release_date: string;
  cover_url: string;
  spotify_url: string;
  bandcamp_url: string;
  tracks: Track[];
  picks: string[];
  blurb: string;
  scrobbles: number | null;
  listens: number | null;
  /** Rank in the today view; null when it isn't on today's list. */
  today_position: number | null;
  /** Replaces blurb in the today view when set. */
  today_note: string;
  /** Discovered after the fact: never part of the original shortlist. */
  added_later: boolean;
  /** When you last played it (ISO, UTC), from your listening history; null when unknown. */
  last_played: string | null;
};

export type Link = { label: string; url: string };

export type List = {
  id: number;
  year: number;
  title: string;
  intro: string;
  published: boolean;
  links: Link[];
  /** Positions past this are shown unnumbered, alphabetical by artist; null numbers all. */
  unranked_after: number | null;
  /** Whether today's list has been created (a copy of the original). */
  today_started: boolean;
  today_published: boolean;
  /** Empty means the today view shows the original intro / links. */
  today_intro: string;
  today_links: Link[];
  today_unranked_after: number | null;
};

/** `ranked`, `shortlist` and `dismissed` describe the original list; `today`
 * is today's ranking in order; `later` are the albums discovered since, and
 * `later_dismissed` the ones of those you said no to. */
export type ListWithEntries = List & {
  ranked: Entry[];
  shortlist: Entry[];
  dismissed: Entry[];
  today: Entry[];
  later: Entry[];
  later_dismissed: Entry[];
};

export type View = "then" | "today";

/** One ranked album on a published list. `position` is null where the list
 * doesn't show a number for it. */
export type Appearance = { id: number; year: number; artist: string; album: string; position: number | null };

/** A live show you went to: one artist's set, ranked within its year. */
export type Show = {
  id: number;
  /** setlist.fm's setlist id; null for a show added by hand. */
  setlist_id: string | null;
  /** YYYY-MM-DD. */
  event_date: string;
  year: number;
  status: Status;
  position: number | null;
  artist: string;
  venue: string;
  city: string;
  country: string;
  festival: string;
  stage: string;
  setlist_url: string;
  /** Out of 10; null when not rated yet. */
  rating: number | null;
};

/** A year's shows: the list in order, the candidates (best rated first) and the ones you said no to. */
export type ShowYear = { year: number; ranked: Show[]; shortlist: Show[]; dismissed: Show[] };
