"use client";

import { useState } from "react";

/** A link to one album on this page. A click also copies its full address;
 * without script, or if copying is refused, it is still a plain link. */
export function AlbumLink({ anchor, name }: { anchor: string; name: string }) {
  const [copied, setCopied] = useState(false);
  function copy() {
    const url = new URL(`#${anchor}`, window.location.href).href;
    navigator.clipboard?.writeText(url).then(
      () => setCopied(true),
      () => {},
    );
  }
  return (
    <a
      href={`#${anchor}`}
      onClick={copy}
      onBlur={() => setCopied(false)}
      aria-label={`Link to ${name}`}
      className="text-sm text-ink underline underline-offset-4 hover:text-navy"
    >
      <span aria-live="polite">{copied ? "Link copied" : "Link"}</span>
    </a>
  );
}
