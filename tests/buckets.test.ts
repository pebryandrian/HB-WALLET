import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const state = vi.hoisted(() => ({ current: null as null | { userId: string | null; supabase: unknown } }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import { saveBucketRule } from "@/lib/budgets/actions";
import { resolveBucketRatios, mergeBucketRuleMeta } from "@/lib/finance/buckets";

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

function setup(tables: Record<string, Row[]> = { profiles: [{ id: USER_ID, meta: { themeChosen: true, notifPrefs: { budget: true, daily: true, recurring: true } } }] }) {
  const fake = createFakeSupabase(tables);
  state.current = { userId: USER_ID, supabase: fake.supabase };
  return fake;
}

beforeEach(() => {
  state.current = null;
});

describe("saveBucketRule", () => {
  it("saves ratios and preserves other meta keys", async () => {
    const fake = setup();
    const res = await saveBucketRule(undefined, form({ need: "60", want: "25", saving: "15" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.profiles[0].meta).toMatchObject({
      themeChosen: true,
      notifPrefs: { budget: true, daily: true, recurring: true },
      bucketRule: { need: 60, want: 25, saving: 15 },
    });
  });

  it("rejects ratios whose sum is not 100", async () => {
    const fake = setup();
    const res = await saveBucketRule(undefined, form({ need: "50", want: "30", saving: "30" }));
    expect(res?.fields?._form).toMatch(/100%/);
    expect(fake.tables.profiles[0].meta).not.toHaveProperty("bucketRule");
  });

  it("rejects non-integer or out-of-range values", async () => {
    setup();
    expect((await saveBucketRule(undefined, form({ need: "50.5", want: "29.5", saving: "20" })))?.fields).toMatchObject({ need: expect.any(String), want: expect.any(String) });
    expect((await saveBucketRule(undefined, form({ need: "-10", want: "90", saving: "20" })))?.fields?.need).toEqual(expect.any(String));
    expect((await saveBucketRule(undefined, form({ need: "abc", want: "50", saving: "20" })))?.fields?.need).toEqual(expect.any(String));
  });

  it("requires a session", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await saveBucketRule(undefined, form({ need: "50", want: "30", saving: "20" })))?.message).toMatch(/sesi habis/i);
  });

  it("falls back to the default ratios when stored meta is invalid", () => {
    expect(resolveBucketRatios(null)).toEqual({ need: 50, want: 30, saving: 20 });
    expect(resolveBucketRatios({ bucketRule: { need: 50, want: 30, saving: 10 } })).toEqual({ need: 50, want: 30, saving: 20 });
    expect(resolveBucketRatios({ bucketRule: { need: "x", want: 30, saving: 20 } })).toEqual({ need: 50, want: 30, saving: 20 });
    expect(resolveBucketRatios({ bucketRule: { need: 70, want: 20, saving: 10 } })).toEqual({ need: 70, want: 20, saving: 10 });
  });

  it("merges bucket rule without clobbering sibling keys", () => {
    const merged = mergeBucketRuleMeta({ timezone: "Asia/Jakarta", themeChosen: true }, { need: 40, want: 40, saving: 20 });
    expect(merged).toEqual({
      timezone: "Asia/Jakarta",
      themeChosen: true,
      bucketRule: { need: 40, want: 40, saving: 20 },
    });
  });
});
