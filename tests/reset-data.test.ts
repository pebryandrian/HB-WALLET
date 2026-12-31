import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";

const state = vi.hoisted(() => ({
  current: null as null | { userId: string | null; supabase: unknown },
}));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { resetFinancialData } from "@/lib/profile/reset-data";
import { resetUserData } from "@/lib/profile/actions";

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

function fakeFetch({ failMatch, existing }: { failMatch?: (url: string, method: string) => boolean; existing?: Set<string> } = {}) {
  const calls: Array<{ url: string; method: string; auth: string | null; body?: string }> = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method,
      auth: headers.get("authorization"),
      body: typeof init?.body === "string" ? init.body : undefined,
    });
    if (failMatch?.(url, method)) {
      return new Response(JSON.stringify({ message: "boom" }), { status: 500 });
    }
    if (existing && !existing.has("/rest/v1/rpc/seed_default_categories")) {
      if (existing.has(url.replace(BASE, "").split("?")[0])) {
        return new Response(JSON.stringify({ message: "missing table" }), { status: 404 });
      }
    }
    return new Response(null, { status: method === "POST" ? 204 : 204 });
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

describe("resetFinancialData", () => {
  it("refuses to run without server credentials", async () => {
    const res = await resetFinancialData({ userId: USER_ID, url: BASE, adminKey: undefined });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/belum dikonfigurasi/i);
  });

  it("clears financial rows in a safe order, reseeds default categories, and keeps the profile/auth account", async () => {
    const { fetchImpl, calls } = fakeFetch();
    const res = await resetFinancialData({ userId: USER_ID, url: BASE, adminKey: "service-key", fetchImpl });
    expect(res).toEqual({ ok: true });

    const urls = calls.map((c) => c.url.replace(BASE, ""));
    const transactions = `/rest/v1/transactions?user_id=eq.${USER_ID}`;
    const wallets = `/rest/v1/wallets?user_id=eq.${USER_ID}`;
    const categories = `/rest/v1/categories?user_id=eq.${USER_ID}`;
    expect(urls.indexOf(transactions)).toBeGreaterThanOrEqual(0);
    expect(urls.indexOf(transactions)).toBeLessThan(urls.indexOf(wallets));
    expect(urls.indexOf(transactions)).toBeLessThan(urls.indexOf(categories));
    for (const table of ["budgets", "notifications", "goals", "debts", "assets", "imports", "recurring_rules"]) {
      expect(urls).toContain(`/rest/v1/${table}?user_id=eq.${USER_ID}`);
    }
    expect(urls).toContain(`/rest/v1/budget_members?budget_owner_id=eq.${USER_ID}`);
    expect(urls).toContain(`/rest/v1/budget_members?member_id=eq.${USER_ID}`);
    expect(urls).toContain(`/rest/v1/budget_invites?owner_id=eq.${USER_ID}`);

    // Keep account, profile, push subscriptions, and auth user intact.
    expect(urls.some((u) => u.includes("/profiles"))).toBe(false);
    expect(urls.some((u) => u.includes("push_subscriptions"))).toBe(false);
    expect(urls.some((u) => u.includes("native_push_tokens"))).toBe(false);
    expect(calls.some((c) => c.url.includes("/auth/v1/admin/users/"))).toBe(false);

    // Last step seeds default categories again via the service-role RPC.
    const seed = calls.at(-1)!;
    expect(seed.url).toBe(`${BASE}/rest/v1/rpc/seed_default_categories`);
    expect(seed.method).toBe("POST");
    expect(seed.auth).toBe("Bearer service-key");
    expect(seed.body).toBe(JSON.stringify({ p_user: USER_ID }));
    expect(calls.filter((c) => c.method === "DELETE").every((c) => c.auth === "Bearer service-key")).toBe(true);
  });

  it("stops on the first failed delete and does not reseed categories", async () => {
    const { fetchImpl, calls } = fakeFetch({
      failMatch: (url) => url.includes("/rest/v1/wallets"),
    });
    const res = await resetFinancialData({ userId: USER_ID, url: BASE, adminKey: "service-key", fetchImpl });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/gagal mereset data/i);
    expect(calls.some((c) => c.url.includes("seed_default_categories"))).toBe(false);
  });

  it("treats an optional missing table as already cleared", async () => {
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "DELETE" && url.includes("/rest/v1/assets?")) {
        return new Response(JSON.stringify({ code: "PGRST205", message: "Could not find the table 'public.assets'" }), { status: 404 });
      }
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    const res = await resetFinancialData({ userId: USER_ID, url: BASE, adminKey: "service-key", fetchImpl });
    expect(res).toEqual({ ok: true });
  });

  it("reports an error when reseeding default categories fails (retry is safe)", async () => {
    const { fetchImpl, calls } = fakeFetch({
      failMatch: (url, method) => method === "POST" && url.includes("seed_default_categories"),
    });
    const res = await resetFinancialData({ userId: USER_ID, url: BASE, adminKey: "service-key", fetchImpl });
    expect(res.ok).toBe(false);
    expect(calls.some((c) => c.url.includes("seed_default_categories"))).toBe(true);
  });
});

describe("resetUserData action", () => {
  function setup() {
    state.current = { userId: USER_ID, supabase: {} };
  }

  it("requires the RESET confirmation before touching anything", async () => {
    setup();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", BASE);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");

    for (const confirm of ["", "RESET!", "RESE"]) {
      const res = await resetUserData(undefined, form({ confirm }));
      expect(res?.ok).toBe(false);
      expect(res?.message).toMatch(/ketik reset/i);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("requires a logged-in session", async () => {
    setup();
    state.current!.userId = null;
    const res = await resetUserData(undefined, form({ confirm: "RESET" }));
    expect(res?.ok).toBe(false);
    expect(res?.message).toMatch(/sesi habis/i);
  });

  it("resets financial data with a case-insensitive confirmation", async () => {
    setup();
    const { fetchImpl, calls } = fakeFetch();
    vi.stubGlobal("fetch", fetchImpl);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", BASE);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");

    const res = await resetUserData(undefined, form({ confirm: " reset " }));
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/direset/i);
    expect(calls.some((c) => c.url === `${BASE}/rest/v1/transactions?user_id=eq.${USER_ID}`)).toBe(true);
    expect(calls.some((c) => c.url.includes("/auth/v1/admin/users/"))).toBe(false);
  });

  it("reports a failure without claiming success when the server reset fails", async () => {
    setup();
    const { fetchImpl } = fakeFetch({ failMatch: (url) => url.includes("/rest/v1/transactions") });
    vi.stubGlobal("fetch", fetchImpl);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", BASE);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-key");

    const res = await resetUserData(undefined, form({ confirm: "RESET" }));
    expect(res?.ok).toBe(false);
    expect(res?.message).toMatch(/gagal mereset data/i);
  });
});
