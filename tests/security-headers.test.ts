import { describe, expect, it } from "vitest";
import config from "@/next.config";
import { securityHeaders } from "@/lib/security-headers";

const byKey = (dev?: boolean) => Object.fromEntries(securityHeaders(dev).map((h) => [h.key, h.value]));

describe("security headers", () => {
  it("are applied to every path", async () => {
    const rules = await config.headers!();
    expect(rules).toEqual([{ source: "/:path*", headers: securityHeaders() }]);
  });

  it("refuse framing, sniffing, plugins and foreign form posts", () => {
    const h = byKey();
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    for (const directive of ["frame-ancestors 'none'", "object-src 'none'", "form-action 'self'", "base-uri 'self'"]) {
      expect(h["Content-Security-Policy"]).toContain(directive);
    }
  });

  it("allow eval only in development", () => {
    expect(byKey()["Content-Security-Policy"]).not.toContain("unsafe-eval");
    expect(byKey(true)["Content-Security-Policy"]).toContain("unsafe-eval");
  });
});
