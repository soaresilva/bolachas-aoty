/** The year the site features: where / goes while nothing is published, and what /admin opens by default. */
export const FEATURED_YEAR = Number(process.env.FEATURED_YEAR || 2026);

/** The throwaway year `npm run smoke` writes to. The only list that can be deleted. */
export const SCRATCH_YEAR = 2099;

/** The year an admin page edits: ?year=2025, else the featured year. */
export function adminYear(raw: string | string[] | undefined): number {
  const year = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : FEATURED_YEAR;
}

/** Which of a year's two lists a page is about: ?view=today, else the original. */
export function adminView(raw: string | string[] | null | undefined): "then" | "today" {
  return (Array.isArray(raw) ? raw[0] : raw) === "today" ? "today" : "then";
}

/** The years the admin links to: every list, the featured year, and the one open. */
export function adminYears(listYears: number[], current: number): number[] {
  return [...new Set([...listYears, FEATURED_YEAR, current])].sort((a, b) => b - a);
}

/** Absolute base for share cards, robots.txt and the sitemap: SITE_URL if
 * set, else Vercel's production domain. */
export const SITE_URL = (
  process.env.SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")
).replace(/\/$/, "");

/** Where / goes: the newest published year, else the featured one.
 * `years` is newest first. */
export function homeYear(years: { year: number }[]): number {
  return years.find((y) => y.year !== SCRATCH_YEAR)?.year ?? FEATURED_YEAR;
}
