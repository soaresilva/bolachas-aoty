import { splitNumbering } from "./layout";
import { escapeHtml, linkSite, paragraphs, pickedTracks, titleLink, trackUrl } from "./text";
import type { ListWithEntries } from "./types";

// A self-contained HTML version of the list for a WordPress post: paste the
// file's contents into a Custom HTML block. Inline styles only, because the
// theme's stylesheet doesn't know these classes; plain markup otherwise, so
// the theme's fonts and colors still apply.

const p = (text: string) =>
  paragraphs(text)
    .map((lines) => `<p>${lines.map(escapeHtml).join("<br>")}</p>`)
    .join("\n");

export function renderWordPressHtml(list: ListWithEntries): string {
  const { numbered, alphabetical } = splitNumbering(list.ranked, list.unranked_after);
  const items = [...numbered, ...alphabetical].map((e) => {
    const unnumbered = alphabetical.includes(e);
    const picks = pickedTracks(e.tracks, e.picks)
      .map((t) => `<a href="${trackUrl(t.id)}">${escapeHtml(t.name)}</a>`)
      .join(" · ");
    const link = titleLink(e);
    const newTab = link && linkSite(link) === "Bandcamp" ? ' target="_blank" rel="noopener"' : "";
    const title = link ? `<a href="${escapeHtml(link)}"${newTab}>${escapeHtml(e.album)}</a>` : escapeHtml(e.album);
    const alt = escapeHtml(`${e.artist} - ${e.album} cover`);
    return [
      `<div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start;margin:0 0 40px">`,
      `<a href="${escapeHtml(e.spotify_url)}"${linkSite(e.spotify_url) === "Bandcamp" ? ' target="_blank" rel="noopener"' : ""}><img src="${escapeHtml(e.cover_url)}" alt="${alt}" width="240" height="240" style="width:240px;height:240px;object-fit:cover;border-radius:4px" loading="lazy"></a>`,
      `<div style="flex:1;min-width:240px">`,
      unnumbered ? "" : `<p style="font-size:2.5em;font-weight:800;line-height:1;margin:0 0 8px">${e.position}</p>`,
      `<h3 style="margin:0">${escapeHtml(e.artist)}</h3>`,
      `<p style="margin:0;font-size:1.25em"><em>${title}</em></p>`,
      e.label ? `<p style="margin:4px 0 0;opacity:.7">${escapeHtml(e.label)}</p>` : "",
      picks ? `<p style="margin:12px 0 0">Key tracks: ${picks}</p>` : "",
      e.blurb ? p(e.blurb) : "",
      `</div>`,
      `</div>`,
    ]
      .filter(Boolean)
      .join("\n");
  });
  const links = list.links.map((l) => `<a href="${escapeHtml(l.url)}">${escapeHtml(l.label)}</a>`).join(" · ");
  return [`<!-- ${escapeHtml(list.title)} -->`, list.intro ? p(list.intro) : "", links ? `<p>${links}</p>` : "", ...items].filter(Boolean).join("\n\n") + "\n";
}
