import type { Db } from "./db";

// Caps password guessing. Kept in Postgres because serverless instances share no
// memory. The limit is per client address, so a stranger guessing can't lock the
// owner out.

export const LOGIN_LIMIT = 10;
export const LOGIN_WINDOW_MINUTES = 15;

/** Vercel overwrites x-forwarded-for with the real client address, so it can't
 * be spoofed there. Behind another host, check that before relying on it. */
export function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

/** Records the attempt before the password is checked, so parallel guesses
 * can't all slip under the limit. False means refuse without checking. */
export async function claimAttempt(db: Db, ip: string) {
  await db.query("DELETE FROM login_attempts WHERE at < now() - make_interval(mins => $1)", [LOGIN_WINDOW_MINUTES]);
  const [{ id }] = await db.query<{ id: number }>("INSERT INTO login_attempts (ip) VALUES ($1) RETURNING id", [ip]);
  const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM login_attempts WHERE ip = $1", [ip]);
  if (n <= LOGIN_LIMIT) return true;
  // Refused attempts don't count, so the block ends one window after the last
  // counted guess and the table stays small.
  await db.query("DELETE FROM login_attempts WHERE id = $1", [id]);
  return false;
}

export async function clearAttempts(db: Db, ip: string) {
  await db.query("DELETE FROM login_attempts WHERE ip = $1", [ip]);
}
