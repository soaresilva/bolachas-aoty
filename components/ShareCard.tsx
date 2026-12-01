import { ImageResponse } from "next/og";
import { getPublishedList } from "@/lib/public";
import type { View } from "@/lib/types";
import { todayView } from "@/lib/views";

export const size = { width: 1200, height: 630 };

// Share card: the title next to the top four covers.
export async function shareCard(params: Promise<{ year: string }>, view: View) {
  const year = Number((await params).year);
  const published = Number.isInteger(year) ? await getPublishedList(year, view) : null;
  const list = published && view === "today" ? todayView(published) : published;
  const covers = (list?.ranked ?? []).slice(0, 4).map((e) => e.cover_url).filter(Boolean);
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "#003366", color: "#ffffff", padding: 60, gap: 48 }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1 }}>
          <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: 4, color: "#3eb7fc" }}>{`BOLACHAS.ORG · ${year}${view === "today" ? " · TODAY" : ""}`}</div>
          <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>{list?.title ?? `Albums of ${year}`}</div>
          <div style={{ fontSize: 28, color: "#8ed1fc" }}>{list ? `${list.ranked.length} albums` : ""}</div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", width: 510, height: 510, gap: 10 }}>
          {covers.map((src, i) => (
            // eslint-disable-next-line jsx-a11y/alt-text, @next/next/no-img-element -- rendered to PNG by satori, never shown as HTML
            <img key={i} src={src} width={250} height={250} style={{ objectFit: "cover" }} />
          ))}
        </div>
      </div>
    ),
    size,
  );
}
