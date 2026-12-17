-- Idempotent: `npm run migrate` applies this whole file on every deploy.

CREATE TABLE IF NOT EXISTS lists (
  id          serial PRIMARY KEY,
  year        integer NOT NULL UNIQUE,
  title       text NOT NULL DEFAULT '',
  intro       text NOT NULL DEFAULT '',
  published   boolean NOT NULL DEFAULT false,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS entries (
  id                serial PRIMARY KEY,
  list_id           integer NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  -- 'ranked' entries are the list; 'shortlist' holds candidates (imported
  -- from listening history or added by hand) that aren't placed yet;
  -- 'dismissed' are candidates you said no to, kept so a re-import doesn't
  -- bring them back.
  status            text NOT NULL DEFAULT 'shortlist' CHECK (status IN ('ranked', 'shortlist', 'dismissed')),
  position          integer,
  spotify_album_id  text NOT NULL,
  artist            text NOT NULL,
  album             text NOT NULL,
  label             text NOT NULL DEFAULT '',
  release_date      text NOT NULL DEFAULT '',
  cover_url         text NOT NULL DEFAULT '',
  spotify_url       text NOT NULL DEFAULT '',
  tracks            jsonb NOT NULL DEFAULT '[]',
  picks             jsonb NOT NULL DEFAULT '[]',
  blurb             text NOT NULL DEFAULT '',
  scrobbles         integer,
  listens           real,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (list_id, spotify_album_id),
  -- Deferred so a reorder can rewrite every position in one transaction.
  CONSTRAINT entries_position_unique UNIQUE (list_id, position) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT entries_position_matches_status CHECK (
    (status = 'ranked' AND position >= 1) OR (status <> 'ranked' AND position IS NULL)
  ),
  CONSTRAINT entries_at_most_two_picks CHECK (jsonb_array_length(picks) <= 2)
);

CREATE INDEX IF NOT EXISTS entries_list_status ON entries (list_id, status, position);

-- Added for 2025: links shown under the intro (the year's playlists).
ALTER TABLE lists ADD COLUMN IF NOT EXISTS links jsonb NOT NULL DEFAULT '[]';

-- Added for 2021: positions past this number are shown unnumbered, in
-- alphabetical order of artist. NULL numbers every position.
ALTER TABLE lists ADD COLUMN IF NOT EXISTS unranked_after integer CHECK (unranked_after IS NULL OR unranked_after >= 1);

-- The album's Bandcamp page, linked from its title. '' when it has none.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS bandcamp_url text NOT NULL DEFAULT '';

-- Recent admin login attempts that did not succeed, per client address, for the
-- limit in lib/login-limit.ts. Rows older than the window are pruned on use.
CREATE TABLE IF NOT EXISTS login_attempts (
  id  serial PRIMARY KEY,
  ip  text NOT NULL,
  at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS login_attempts_ip_at ON login_attempts (ip, at);

-- The "today" view: a second ranking of the same year's albums, as you see
-- them now. status/position above keep meaning the list at the time.
-- today_position is independent of status; NULL means not on today's list.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS today_position integer CHECK (today_position >= 1);
-- Replaces blurb in the today view when set.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS today_note text NOT NULL DEFAULT '';
-- Discovered after the fact (added from the today view): kept out of the
-- original list's shortlist.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS added_later boolean NOT NULL DEFAULT false;

ALTER TABLE lists ADD COLUMN IF NOT EXISTS today_started_at timestamptz;
ALTER TABLE lists ADD COLUMN IF NOT EXISTS today_published boolean NOT NULL DEFAULT false;
ALTER TABLE lists ADD COLUMN IF NOT EXISTS today_intro text NOT NULL DEFAULT '';
ALTER TABLE lists ADD COLUMN IF NOT EXISTS today_links jsonb NOT NULL DEFAULT '[]';
ALTER TABLE lists ADD COLUMN IF NOT EXISTS today_unranked_after integer CHECK (today_unranked_after IS NULL OR today_unranked_after >= 1);

-- ADD CONSTRAINT has no IF NOT EXISTS, and this file runs on every deploy.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'entries_today_position_unique' AND conrelid = 'entries'::regclass
  ) THEN
    ALTER TABLE entries ADD CONSTRAINT entries_today_position_unique
      UNIQUE (list_id, today_position) DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;

-- When you last played the album, from your whole listening history
-- (spotify-curator's aoty_history.py, contract v3). NULL when unknown.
ALTER TABLE entries ADD COLUMN IF NOT EXISTS last_played timestamptz;

-- Live shows you went to (admin only for now): one row per artist's set,
-- ranked per year like the albums. The year follows from the date.
-- setlist_id is setlist.fm's id for the setlist (imported from your
-- "attended" list); NULL for a show added by hand.
CREATE TABLE IF NOT EXISTS shows (
  id           serial PRIMARY KEY,
  setlist_id   text UNIQUE,
  event_date   date NOT NULL,
  year         integer GENERATED ALWAYS AS (extract(year FROM event_date)::integer) STORED,
  status       text NOT NULL DEFAULT 'shortlist' CHECK (status IN ('ranked', 'shortlist', 'dismissed')),
  position     integer,
  artist       text NOT NULL,
  venue        text NOT NULL DEFAULT '',
  city         text NOT NULL DEFAULT '',
  country      text NOT NULL DEFAULT '',
  -- Filled from setlist.fm's tour name when it names a festival, else by hand.
  festival     text NOT NULL DEFAULT '',
  stage        text NOT NULL DEFAULT '',
  setlist_url  text NOT NULL DEFAULT '',
  -- Your mark out of 10; NULL until you give one.
  rating       smallint CHECK (rating BETWEEN 0 AND 10),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shows_position_unique UNIQUE (year, position) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT shows_position_matches_status CHECK (
    (status = 'ranked' AND position >= 1) OR (status <> 'ranked' AND position IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS shows_year_status ON shows (year, status, position);
