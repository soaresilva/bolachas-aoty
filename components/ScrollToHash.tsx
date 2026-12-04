"use client";

import { useEffect } from "react";

/** The list streams in after the browser has already looked for the address's
 * #anchor and found nothing, so go there once the albums exist. Left alone if
 * the page is already scrolled (a reload, or the visitor got there first). */
export function ScrollToHash() {
  useEffect(() => {
    if (window.scrollY === 0 && window.location.hash) {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    }
  }, []);
  return null;
}
