import { describe, expect, it } from "vitest";

import {
  NATIVE_APP_ID,
  NATIVE_AUTH_REDIRECT,
  NATIVE_PUSH_MESSAGE,
  nativeUrlToRoute,
  parseNativeAuthCallback,
} from "@/lib/native/platform";

describe("native deep link helpers", () => {
  it("uses one app id for the Capacitor app, OAuth redirect, and deep links", () => {
    expect(NATIVE_APP_ID).toBe("app.hbwallet.mobile");
    expect(NATIVE_AUTH_REDIRECT).toBe("app.hbwallet.mobile://auth/callback");
    expect(NATIVE_PUSH_MESSAGE).toMatch(/native/i);
  });

  it("parses the OAuth callback deep link with code, next, and error states", () => {
    expect(parseNativeAuthCallback("app.hbwallet.mobile://auth/callback?code=abc123&next=%2Ftujuan")).toEqual({
      code: "abc123",
      next: "/tujuan",
      error: false,
    });
    expect(parseNativeAuthCallback("app.hbwallet.mobile://auth/callback?code=xyz")).toEqual({
      code: "xyz",
      next: "/dashboard",
      error: false,
    });
    expect(parseNativeAuthCallback("app.hbwallet.mobile://auth/callback?error=access_denied")).toEqual({
      code: null,
      next: "/dashboard",
      error: true,
    });
    expect(parseNativeAuthCallback("app.hbwallet.mobile://auth/callback")).toEqual({
      code: null,
      next: "/dashboard",
      error: false,
    });
    // Open redirect attempts are normalised to the dashboard.
    expect(parseNativeAuthCallback("app.hbwallet.mobile://auth/callback?code=a&next=//evil.test")?.next).toBe("/dashboard");
    expect(parseNativeAuthCallback("app.hbwallet.mobile://auth/callback?code=a&next=https://evil.test")?.next).toBe("/dashboard");
  });

  it("ignores URLs that are not the auth callback", () => {
    expect(parseNativeAuthCallback("https://hbwallet.app/auth/callback?code=abc")).toBeNull();
    expect(parseNativeAuthCallback("app.hbwallet.mobile://tujuan?tab=aktif")).toBeNull();
    expect(parseNativeAuthCallback("")).toBeNull();
  });

  it("maps plain deep links to internal routes only", () => {
    expect(nativeUrlToRoute("app.hbwallet.mobile://tujuan")).toBe("/tujuan");
    expect(nativeUrlToRoute("app.hbwallet.mobile://transaksi/baru?type=income")).toBe("/transaksi/baru?type=income");
    expect(nativeUrlToRoute("app.hbwallet.mobile:///budget?month=2026-12-01")).toBe("/budget?month=2026-12-01");
    // Root and auth callbacks are not plain routes; foreign URLs are rejected.
    expect(nativeUrlToRoute("app.hbwallet.mobile://")).toBeNull();
    expect(nativeUrlToRoute("app.hbwallet.mobile://auth/callback?code=x")).toBeNull();
    expect(nativeUrlToRoute("https://hbwallet.app/tujuan")).toBeNull();
    expect(nativeUrlToRoute("other.app://tujuan")).toBeNull();
  });
});
