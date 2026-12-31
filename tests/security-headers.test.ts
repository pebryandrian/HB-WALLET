import { describe, expect, it } from "vitest";

import nextConfig from "../next.config";

type HeaderEntry = { source: string; headers: { key: string; value: string }[] };

describe("security headers", () => {
  it("applies CSP, Permissions-Policy, and COOP to every route alongside the baseline headers", async () => {
    const headersFn = nextConfig.headers;
    expect(headersFn).toBeTypeOf("function");
    const entries = (await headersFn!()) as HeaderEntry[];
    const global = entries.find((entry) => entry.source === "/(.*)");
    expect(global).toBeDefined();
    const byKey = new Map(global!.headers.map((h) => [h.key, h.value]));

    expect(byKey.get("X-Content-Type-Options")).toBe("nosniff");
    expect(byKey.get("X-Frame-Options")).toBe("DENY");
    expect(byKey.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(byKey.get("Cross-Origin-Opener-Policy")).toBe("same-origin-allow-popups");
    expect(byKey.get("Permissions-Policy")).toMatch(/camera=\(\)/);
    expect(byKey.get("Permissions-Policy")).toMatch(/microphone=\(\)/);

    const csp = byKey.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("form-action 'self' https://accounts.google.com");
    expect(csp).toContain("https://*.supabase.co");
    expect(csp).toContain("wss://*.supabase.co");
    // Inline scripts/styles are required by Next.js pre-paint scripts and React style props.
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
  });
});
