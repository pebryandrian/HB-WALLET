import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CAT_NEED = "22222222-2222-4222-8222-222222222222";
const CAT_NEED_2 = "33333333-3333-4333-8333-333333333333";
const CAT_WANT = "44444444-4444-4444-8444-444444444444";

const state = vi.hoisted(() => ({ current: null as null | { userId: string | null; supabase: unknown } }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import { applyOnboardingBudget } from "@/lib/onboarding/budget-actions";

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

function baseTables(): Record<string, Row[]> {
  return {
    profiles: [{ id: USER_ID, month_start_day: 1, meta: null }],
    categories: [
      { id: CAT_NEED, user_id: USER_ID, name: "Makan", icon: "utensils", type: "expense", archived: false, bucket: "need" },
      { id: CAT_NEED_2, user_id: USER_ID, name: "Transport", icon: "bike", type: "expense", archived: false, bucket: "need" },
      { id: CAT_WANT, user_id: USER_ID, name: "Hiburan", icon: "gamepad-2", type: "expense", archived: false, bucket: "want" },
      { id: "55555555-5555-4555-8555-555555555555", user_id: USER_ID, name: "Gaji", icon: "banknote", type: "income", archived: false, bucket: null },
    ],
    budgets: [],
    transactions: [],
  };
}

function setup(tables = baseTables(), options: Parameters<typeof createFakeSupabase>[1] = {}) {
  const fake = createFakeSupabase(tables, options);
  state.current = { userId: USER_ID, supabase: fake.supabase };
  return fake;
}

beforeEach(() => {
  state.current = null;
});

describe("applyOnboardingBudget", () => {
  it("fills category budgets + total from the entered monthly income using the 50/30/20 template", async () => {
    const fake = setup();
    const res = await applyOnboardingBudget(
      undefined,
      form({ income: "10000000", use_template: "on", total_amount: "0" }),
    );
    expect(res?.ok).toBe(true);
    expect(res?.totalAmount).toBe(8_000_000);
    expect(res?.categoryCount).toBe(3);
    const budgets = fake.tables.budgets;
    // need 50% = 5jt / 2 = 2,5jt; want 30% = 3jt; total = 80% = 8jt.
    expect(budgets.find((b) => b.category_id === CAT_NEED)?.amount).toBe(2_500_000);
    expect(budgets.find((b) => b.category_id === CAT_NEED_2)?.amount).toBe(2_500_000);
    expect(budgets.find((b) => b.category_id === CAT_WANT)?.amount).toBe(3_000_000);
    expect(budgets.find((b) => b.category_id === null)?.amount).toBe(8_000_000);
    expect(budgets.find((b) => b.category_id === "55555555-5555-4555-8555-555555555555")).toBeUndefined();
  });

  it("applies the rollover flag to the template total budget", async () => {
    const fake = setup();
    const res = await applyOnboardingBudget(
      undefined,
      form({ income: "5000000", use_template: "on", rollover: "on" }),
    );
    expect(res?.ok).toBe(true);
    expect(fake.tables.budgets.find((b) => b.category_id === null)?.rollover).toBe(true);
  });

  it("saves only a manual total budget when no income is entered", async () => {
    const fake = setup();
    const res = await applyOnboardingBudget(
      undefined,
      form({ income: "0", total_amount: "3000000", rollover: "on" }),
    );
    expect(res?.ok).toBe(true);
    const total = fake.tables.budgets.find((b) => b.category_id === null);
    expect(total?.amount).toBe(3_000_000);
    expect(total?.rollover).toBe(true);
    expect(fake.tables.budgets).toHaveLength(1);
  });

  it("accepts skipping budget setup during onboarding", async () => {
    const fake = setup();
    const res = await applyOnboardingBudget(undefined, form({ income: "0", total_amount: "0" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.budgets).toHaveLength(0);
  });

  it("validates tiny totals, huge income, missing session, and missing migration 0014", async () => {
    const fake = setup();
    const tiny = await applyOnboardingBudget(undefined, form({ income: "0", total_amount: "500" }));
    expect(tiny?.fields?.total_amount).toMatch(/minimal/i);
    const huge = await applyOnboardingBudget(undefined, form({ income: "999999999999999", use_template: "on" }));
    expect(huge?.fields?.income).toMatch(/terlalu besar/i);

    state.current = { userId: null, supabase: fake.supabase };
    expect((await applyOnboardingBudget(undefined, form({ income: "5000000", use_template: "on" })))?.message).toMatch(
      /sesi habis/i,
    );

    const missing = setup(baseTables(), { missingBucketColumn: true });
    const res = await applyOnboardingBudget(undefined, form({ income: "5000000", use_template: "on" }));
    expect(res?.message).toMatch(/migrasi 0014/i);
    expect(missing.tables.budgets).toHaveLength(0);
  });
});
