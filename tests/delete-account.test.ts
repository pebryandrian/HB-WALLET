import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";

const state = vi.hoisted(() => ({
  current: null as null | {
    userId: string | null;
    supabase: unknown;
    signOut?: () => Promise<{ error: null }>;
  },
}));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { deleteAccountData } from "@/lib/profile/delete-account";
import { deleteAccount } from "@/lib/profile/actions";

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

/** Fake fetch that records every call and can fail selected URLs. */
function fakeFetch({ failMatch }: { failMatch?: (url: string) => boolean } = {}) {
  const calls: Array<{ url: string; method: string; auth: string | null }> = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    calls.push({ url, method: init?.method ?? "GET", auth: headers.get("authorization") });
    if (failMatch?.(url)) {
      return new Response(JSON.stringify({ message: "boom" }), { status: 500 });
    }
    return new Response(null, { status: url.includes("/auth/v1/admin/users/") ? 200 : 204 });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const BASE = "https://project.supabase.co";

beforeEach(() => {
  state.current = null;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("deleteAccountData", () => {
  it("refuses to run without server credentials", async () => {
    const res = await deleteAccountData({ userId: USER_ID, url: BASE, adminKey: undefined });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/belum dikonfigurasi/i);
  });

  it("deletes every owned row in a safe order, then the auth user", async () => {
    const { fetchImpl, calls } = fakeFetch();
    const res = await deleteAccountData({ userId: USER_ID, url: BASE, adminKey: "service-key", fetchImpl });
    expect(res).toEqual({ ok: true });

    const urls = calls.map((c) => c.url.replace(BASE, ""));
    // Transactions must go before wallets/categories (ON DELETE RESTRICT).
    expect(urls.indexOf("/rest/v1/transactions?user_id=eq." + USER_ID)).toBeLessThan(
      urls.indexOf("/rest/v1/wallets?user_id=eq." + USER_ID),
    );
    expect(urls.indexOf("/rest/v1/transactions?user_id=eq." + USER_ID)).toBeLessThan(
      urls.indexOf("/rest/v1/categories?user_id=eq." + USER_ID),
    );
    // Membership columns and profile, then the auth account last.
    expect(urls).toContain(`/rest/v1/budget_members?budget_owner_id=eq.${USER_ID}`);
    expect(urls).toContain(`/rest/v1/budget_members?member_id=eq.${USER_ID}`);
    expect(urls).toContain(`/rest/v1/budget_invites?owner_id=eq.${USER_ID}`);
    expect(urls).toContain(`/rest/v1/profiles?id=eq.${USER_ID}`);
    expect(urls.at(-1)).toBe(`/auth/v1/admin/users/${USER_ID}`);
    const deletes = calls.filter((c) => c.method === "DELETE");
    expect(deletes.every((c) => c.url.includes("/rest/v1/") || c.url.includes("/auth/v1/"))).toBe(true);
    expect(deletes.every((c) => c.auth === "Bearer service-key")).toBe(true);
  });

  it("stops on the first failed delete and reports a generic error", async () => {
    const { fetchImpl, calls } = fakeFetch({
      failMatch: (url) => url.includes("/rest/v1/wallets"),
    });
    const res = await deleteAccountData({ userId: USER_ID, url: BASE, adminKey: "service-key", fetchImpl });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/gagal menghapus akun/i);
    // Never reached the auth user deletion after a failure.
    expect(calls.some((c) => c.url.includes("/auth/v1/admin/users/"))).toBe(false);
  });

  it("treats an already-missing auth user as success", async () => {
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (method === "DELETE" && url.includes("/auth/v1/admin/users/")) {
        return new Response(JSON.stringify({ message: "User not found" }), { status: 404 });
      }
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    const res = await deleteAccountData({ userId: USER_ID, url: BASE, adminKey: "service-key", fetchImpl });
    expect(res).toEqual({ ok: true });
  });

  it("continues when an optional table is not available yet (404)", async () => {
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      // Simulate migration 0015 not applied: assets table missing.
      if (method === "DELETE" && url.includes("/rest/v1/assets?")) {
        return new Response(JSON.stringify({ code: "PGRST205", message: "Could not find the table 'public.assets'" }), { status: 404 });
      }
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    const res = await deleteAccountData({ userId: USER_ID, url: BASE, adminKey: "service-key", fetchImpl });
    expect(res).toEqual({ ok: true });
  });
});

describe("deleteAccount action", () => {
  function setup() {
    const signOut = vi.fn(async () => ({ error: null }));
    state.current = { userId: USER_ID, supabase: { auth: { signOut } }, signOut };
    return { signOut };
  }

  it("requires the HAPUS confirmation before touching anything", async () => {
    setup();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", BASE);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");

    for (const confirm of ["", "HAPUS!", "HAPU"]) {
      const res = await deleteAccount(undefined, form({ confirm }));
      expect(res?.ok).toBe(false);
      expect(res?.message).toMatch(/ketik hapus/i);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("requires a logged-in session", async () => {
    setup();
    state.current!.userId = null;
    const res = await deleteAccount(undefined, form({ confirm: "HAPUS" }));
    expect(res?.ok).toBe(false);
    expect(res?.message).toMatch(/sesi habis/i);
  });

  it("deletes the account (case-insensitive confirmation) and signs out", async () => {
    const { signOut } = setup();
    const { fetchImpl, calls } = fakeFetch();
    vi.stubGlobal("fetch", fetchImpl);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", BASE);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");

    const res = await deleteAccount(undefined, form({ confirm: " hapus " }));
    expect(res?.ok).toBe(true);
    expect(calls.some((c) => c.url === `${BASE}/auth/v1/admin/users/${USER_ID}`)).toBe(true);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("keeps the session when the server deletion fails", async () => {
    const { signOut } = setup();
    const { fetchImpl } = fakeFetch({ failMatch: (url) => url.includes("/rest/v1/transactions") });
    vi.stubGlobal("fetch", fetchImpl);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", BASE);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");

    const res = await deleteAccount(undefined, form({ confirm: "HAPUS" }));
    expect(res?.ok).toBe(false);
    expect(signOut).not.toHaveBeenCalled();
  });
});
