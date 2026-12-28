import { describe, expect, it } from "vitest";

import { jakartaISODate, runCron } from "@/lib/cron/run-cron";

type FetchCall = { url: string; method: string; headers: Record<string, string>; body?: string };

function fakeFetch(options: {
  recurring?: { status?: number; body?: unknown };
  profiles?: Record<string, unknown>[] | { status: number };
}) {
  const calls: FetchCall[] = [];
  const recurring = options.recurring ?? { status: 200, body: 3 };
  const profiles = options.profiles ?? [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, method: init?.method ?? "GET", headers, body: init?.body as string | undefined });
    if (url.includes("/rest/v1/rpc/run_due_recurring")) {
      return new Response(JSON.stringify(recurring.body ?? null), { status: recurring.status ?? 200 });
    }
    if (url.includes("/rest/v1/profiles")) {
      const status = Array.isArray(profiles) ? 200 : profiles.status;
      return new Response(JSON.stringify(Array.isArray(profiles) ? profiles : null), { status });
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const BASE = "https://contoh.supabase.co";
const KEY = "service-role-key";

describe("runCron", () => {
  it("fails clearly (503) when the service role is not configured", async () => {
    const res = await runCron({ url: BASE, serviceKey: "", now: new Date("2026-12-28T22:00:00.000Z") });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(503);
    expect(res.summary.ok).toBe(false);
    expect(res.summary.recurringInserted).toBe(0);
  });

  it("computes the WIB calendar date (cron runs 22:00 UTC = 05:00 WIB)", () => {
    expect(jakartaISODate(new Date("2026-12-28T22:00:00.000Z"))).toBe("2026-12-29");
    expect(jakartaISODate(new Date("2026-12-29T16:59:59.000Z"))).toBe("2026-12-29");
    expect(jakartaISODate(new Date("2026-12-29T17:00:00.000Z"))).toBe("2026-12-30");
  });

  it("runs due recurring rules and notifies every onboarded user", async () => {
    const { fetchImpl, calls } = fakeFetch({
      recurring: { status: 200, body: 4 },
      profiles: [{ id: "u1" }, { id: "u2" }, { id: "u3" }],
    });
    const notified: string[] = [];
    const days: Date[] = [];
    const isos: string[] = [];
    const res = await runCron({
      url: BASE,
      serviceKey: KEY,
      now: new Date("2026-12-28T22:00:00.000Z"),
      fetchImpl,
      notify: async (userId, day, iso) => {
        notified.push(userId);
        days.push(day);
        isos.push(iso);
        return { created: 1 };
      },
    });

    expect(res.ok).toBe(true);
    expect(res.status).toBe(200);
    expect(res.summary).toMatchObject({
      ok: true,
      recurringInserted: 4,
      usersProcessed: 3,
      usersFailed: 0,
      notificationsCreated: 3,
    });
    expect(notified.sort()).toEqual(["u1", "u2", "u3"]);
    // 2026-12-28T22:00Z is already 2026-12-29 in WIB (UTC+7).
    expect(isos).toEqual(["2026-12-29", "2026-12-29", "2026-12-29"]);
    expect(days.every((d) => d.toISOString() === "2026-12-29T00:00:00.000Z")).toBe(true);

    const rpc = calls.find((c) => c.url.includes("/rest/v1/rpc/run_due_recurring"))!;
    expect(rpc.method).toBe("POST");
    expect(rpc.headers.apikey).toBe(KEY);
    expect(rpc.headers.Authorization).toBe(`Bearer ${KEY}`);
    expect(rpc.body).toBe("{}");

    const profiles = calls.find((c) => c.url.includes("/rest/v1/profiles"))!;
    expect(profiles.url).toContain("onboarded_at=not.is.null");
    expect(profiles.url).toContain("limit=500");
  });

  it("counts a failing user without aborting the rest of the batch", async () => {
    const { fetchImpl } = fakeFetch({ profiles: [{ id: "ok-1" }, { id: "boom" }, { id: "ok-2" }] });
    const res = await runCron({
      url: BASE,
      serviceKey: KEY,
      now: new Date(),
      fetchImpl,
      notify: async (userId) => {
        if (userId === "boom") throw new Error("db down");
        return { created: 0 };
      },
    });
    expect(res.ok).toBe(true);
    expect(res.summary.usersProcessed).toBe(2);
    expect(res.summary.usersFailed).toBe(1);
  });

  it("keeps going when the recurring RPC or the profiles listing fails, and flags it in the summary", async () => {
    const rpcFailed = fakeFetch({ recurring: { status: 500 }, profiles: [{ id: "u1" }] });
    const a = await runCron({
      url: BASE,
      serviceKey: KEY,
      fetchImpl: rpcFailed.fetchImpl,
      notify: async () => ({ created: 2 }),
    });
    expect(a.ok).toBe(true);
    expect(a.summary.recurringInserted).toBe(0);
    expect(a.summary.notificationsCreated).toBe(2);
    expect(a.summary.ok).toBe(false);
    expect(a.summary.error).toContain("recurring 500");

    const listFailed = fakeFetch({ profiles: { status: 403 } });
    const b = await runCron({
      url: BASE,
      serviceKey: KEY,
      fetchImpl: listFailed.fetchImpl,
      notify: async () => ({ created: 1 }),
    });
    expect(b.summary.usersProcessed).toBe(0);
    expect(b.summary.ok).toBe(false);
    expect(b.summary.error).toContain("profiles 403");
  });
});
