// End-to-end smoke check against a running server (local `next start` or
// production). Slower than `npm test` and needs a live database, so it's the
// pre-ship / post-deploy lane, not the commit hook.
//
//   SMOKE_URL=http://localhost:3100 ADMIN_PASSWORD=... AOTY_IMPORT_TOKEN=... npm run smoke
//
// Read-only checks always run. Write checks use a throwaway year (2099, left
// unpublished, deleted at the end) and run on localhost, or anywhere with
// SMOKE_WRITE=1.
import { readFileSync } from "node:fs";

const base = (process.env.SMOKE_URL || "http://localhost:3000").replace(/\/$/, "");
const write = process.env.SMOKE_WRITE === "1" || /localhost|127\.0\.0\.1/.test(base);
const YEAR = 2099;
let failures = 0;

function check(name, ok, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? `: ${detail}` : ""}`);
  if (!ok) failures++;
}

const get = (path, init = {}) => fetch(base + path, { redirect: "manual", ...init });

// --- read-only ---
const root = await get("/");
check("/ redirects to a year", root.status === 307 && /\/\d{4}$/.test(root.headers.get("location") ?? ""), String(root.status));
const home = await (await get(new URL(root.headers.get("location"), base).pathname)).text();
// A fresh database has nothing published; anywhere else the front door must show a list.
check("/ leads to a published list", write || home.includes('id="album-'));
const robots = await get("/robots.txt");
check("robots.txt is served", robots.status === 200 && (await robots.text()).includes("Sitemap:"));
const sitemap = await get("/sitemap.xml");
check("sitemap.xml is served", sitemap.status === 200 && (await sitemap.text()).includes("<urlset"));
check("returning artists page renders", (await get("/artists")).status === 200);
check("admin API refuses anonymous", (await get(`/api/admin/lists/${YEAR}`)).status === 401);
check(
  "import refuses a wrong token",
  (await get("/api/admin/import", { method: "POST", headers: { authorization: "Bearer wrong" }, body: "{}" })).status === 401,
);
const page = await get("/admin/login");
check("login page renders", page.status === 200);
check(
  "security headers are sent",
  page.headers.get("x-frame-options") === "DENY" && /frame-ancestors 'none'/.test(page.headers.get("content-security-policy") ?? ""),
);

if (!write) {
  console.log("(read-only run; set SMOKE_WRITE=1 to exercise edits)");
} else {
  const password = process.env.ADMIN_PASSWORD;
  const token = process.env.AOTY_IMPORT_TOKEN;
  if (!password || !token) throw new Error("write checks need ADMIN_PASSWORD and AOTY_IMPORT_TOKEN");

  const login = await get("/api/auth/login", { method: "POST", body: new URLSearchParams({ password }) });
  const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
  check("login sets a session", login.status === 303 && cookie.startsWith("aoty_session="));
  const admin = (path, method = "GET", body) =>
    get(path, { method, headers: { cookie, "content-type": "application/json" }, body: body && JSON.stringify(body) });

  // Search must only offer full albums of the list's year (reads Spotify, writes nothing).
  const search = await admin("/api/admin/spotify/search?year=2025&q=geese");
  const { hits = [] } = await search.json();
  check(
    "search returns only albums of the year",
    hits.length > 0 && hits.every((h) => h.album_type === "album" && h.release_date.startsWith("2025")),
    `${search.status} ${JSON.stringify(hits.map((h) => [h.album_type, h.release_date]))}`,
  );

  // The finally removes the scratch list even when a check throws.
  try {
    const fixture = JSON.parse(readFileSync(new URL("../contracts/fixtures/aoty_import_v1.json", import.meta.url), "utf8"));
    const imported = await get("/api/admin/import", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ ...fixture, year: YEAR }),
    });
    check("bearer import accepted", imported.status === 200, await imported.clone().text());

    const list = await (await admin(`/api/admin/lists/${YEAR}`)).json();
    const ids = [...list.ranked, ...list.shortlist].map((e) => e.id);
    for (const [i, id] of ids.entries()) await admin(`/api/admin/entries/${id}/place`, "POST", { place: i + 1 });
    check("reorder accepted", (await admin(`/api/admin/lists/${YEAR}/order`, "POST", { ids: [...ids].reverse() })).status === 200);
    check("stale reorder refused", (await admin(`/api/admin/lists/${YEAR}/order`, "POST", { ids: ids.slice(1) })).status === 400);

    // What a hidden page looks like: Next's not-found noindex, and no album
    // anywhere in it. (Its "No list here" text is no use: every page's payload
    // carries it, published or not.)
    const isHidden = (html) =>
      html.includes('<meta name="robots" content="noindex"') && fixture.candidates.every((c) => !html.includes(c.album));

    // Freshness: every edit must show on the very first public request after it.
    await admin(`/api/admin/lists/${YEAR}`, "PATCH", { published: true });
    for (const n of [1, 2, 3]) {
      const marker = `smoke-${Date.now()}-${n}`;
      await admin(`/api/admin/lists/${YEAR}`, "PATCH", { intro: marker });
      const html = await (await get(`/${YEAR}`)).text();
      check(`edit ${n} visible on the first request`, html.includes(marker));
    }
    // Keeps the hidden checks below honest: they must be able to say no.
    check("a published list doesn't look hidden", !isHidden(await (await get(`/${YEAR}`)).text()));
    await admin(`/api/admin/lists/${YEAR}`, "PATCH", { published: false });
    const hidden = await (await get(`/${YEAR}`)).text();
    check("unpublished list hides its albums", isHidden(hidden));

    // Today's view: copy, re-rank, publish; each step visible on the next request.
    const post = (path, body) => admin(path, "POST", body);
    check("today starts", (await post(`/api/admin/lists/${YEAR}/today`)).status === 200);
    check("today cannot start twice", (await post(`/api/admin/lists/${YEAR}/today`)).status === 400);
    const order = (await (await admin(`/api/admin/lists/${YEAR}`)).json()).ranked.map((e) => e.id);
    check("today reorder accepted", (await post(`/api/admin/lists/${YEAR}/today/order`, { ids: [...order].reverse() })).status === 200);
    await post(`/api/admin/entries/${order[0]}/today`, { place: "off" });
    await admin(`/api/admin/lists/${YEAR}`, "PATCH", { published: true });
    const draft = await (await get(`/${YEAR}/today`)).text();
    check("unpublished today view is hidden", isHidden(draft));
    check("no toggle before today is published", !(await (await get(`/${YEAR}`)).text()).includes("Version of this list"));

    const note = `smoke-today-${Date.now()}`;
    await admin(`/api/admin/lists/${YEAR}`, "PATCH", { today_published: true, today_intro: note });
    const todayHtml = await (await get(`/${YEAR}/today`)).text();
    check("today view visible on the first request", todayHtml.includes(note));
    check("today view lists the dropped album", todayHtml.includes("No longer on the list"));
    const thenHtml = await (await get(`/${YEAR}`)).text();
    check("both views carry the toggle", todayHtml.includes("Version of this list") && thenHtml.includes(`href="/${YEAR}/today"`));
    check("the original view shows nothing from today", !thenHtml.includes(note) && !thenHtml.includes("No longer on the list"));
    const card = await get(`/${YEAR}/today/opengraph-image`);
    check("today share card renders", card.status === 200 && card.headers.get("content-type") === "image/png", String(card.status));
    await admin(`/api/admin/lists/${YEAR}`, "PATCH", { published: false });
    check("unpublishing the original hides today too", isHidden(await (await get(`/${YEAR}/today`)).text()));
    const todayExport = await admin(`/api/admin/lists/${YEAR}/export?view=today`);
    check("today export downloads", todayExport.status === 200 && /-today\.html/.test(todayExport.headers.get("content-disposition") ?? ""));

    const exported = await admin(`/api/admin/lists/${YEAR}/export`);
    check("WordPress export downloads", exported.status === 200 && /attachment/.test(exported.headers.get("content-disposition") ?? ""));
  } finally {
    const removed = await admin(`/api/admin/lists/${YEAR}`, "DELETE");
    check("scratch list deleted", removed.status === 200, String(removed.status));
  }
}

console.log(failures ? `${failures} check(s) failed` : "all checks passed");
process.exit(failures ? 1 : 0);
