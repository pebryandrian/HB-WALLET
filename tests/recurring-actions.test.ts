import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER = "99999999-9999-4999-8999-999999999999";
const WALLET_ID = "22222222-2222-4222-8222-222222222222";
const WALLET_ARCHIVED = "44444444-4444-4444-8444-444444444444";
const OTHER_WALLET = "33333333-3333-4333-8333-333333333333";
const CAT_EXPENSE = "55555555-5555-4555-8555-555555555555";
const CAT_INCOME = "66666666-6666-4666-8666-666666666666";
const CAT_ARCHIVED = "77777777-7777-4777-8777-777777777777";
const RULE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const state = vi.hoisted(() => ({ current: null as null | { userId: string | null; supabase: unknown } }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import {
  createRecurringRule,
  deleteRecurringRule,
  setRecurringRuleActive,
  updateRecurringRule,
} from "@/lib/recurring/actions";

function baseTables(): Record<string, Row[]> {
  return {
    wallets: [
      { id: WALLET_ID, user_id: USER_ID, name: "BCA", type: "bank", archived: false },
      { id: WALLET_ARCHIVED, user_id: USER_ID, name: "Lama", type: "cash", archived: true },
      { id: OTHER_WALLET, user_id: OTHER_USER, name: "Orang lain", type: "cash", archived: false },
    ],
    categories: [
      { id: CAT_EXPENSE, user_id: USER_ID, name: "Makan", icon: "utensils", type: "expense", archived: false },
      { id: CAT_INCOME, user_id: USER_ID, name: "Gaji", icon: "banknote", type: "income", archived: false },
      { id: CAT_ARCHIVED, user_id: USER_ID, name: "Arsip", icon: "tag", type: "expense", archived: true },
    ],
    recurring_rules: [
      {
        id: RULE_ID,
        user_id: USER_ID,
        name: "Internet",
        template: {
          type: "expense",
          wallet_id: WALLET_ID,
          to_wallet_id: null,
          category_id: CAT_EXPENSE,
          amount: 300_000,
          note: null,
        },
        frequency: "monthly",
        next_run: "2026-12-28",
        last_run: null,
        remind_days_before: 1,
        auto_post: true,
        active: true,
      },
    ],
  };
}

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

function validForm(overrides: Record<string, string> = {}): FormData {
  return form({
    name: "Langganan internet",
    type: "expense",
    wallet_id: WALLET_ID,
    category_id: CAT_EXPENSE,
    amount: "350000",
    frequency: "monthly",
    next_run: "2027-01-05",
    remind_days_before: "2",
    auto_post: "on",
    active: "on",
    ...overrides,
  });
}

function setup(tables: Record<string, Row[]> = baseTables()) {
  const fake = createFakeSupabase(tables);
  state.current = { userId: USER_ID, supabase: fake.supabase };
  return { fake };
}

beforeEach(() => {
  state.current = null;
});

describe("createRecurringRule", () => {
  it("creates a rule from the flat form shape", async () => {
    const { fake } = setup();
    const res = await createRecurringRule(undefined, validForm());
    expect(res?.ok).toBe(true);
    const inserted = fake.tables.recurring_rules.at(-1)!;
    expect(inserted).toMatchObject({
      user_id: USER_ID,
      name: "Langganan internet",
      frequency: "monthly",
      next_run: "2027-01-05",
      remind_days_before: 2,
      auto_post: true,
      active: true,
    });
    expect(inserted.template).toMatchObject({
      type: "expense",
      wallet_id: WALLET_ID,
      category_id: CAT_EXPENSE,
      amount: 350000,
      to_wallet_id: null,
    });
  });

  it("requires a category for expense/income and drops it for transfer", async () => {
    setup();
    const missing = await createRecurringRule(undefined, validForm({ category_id: "" }));
    expect(missing?.fields?.category_id).toEqual(expect.any(String));

    const transfer = await createRecurringRule(
      undefined,
      form({
        name: "Pindah dana",
        type: "transfer",
        wallet_id: WALLET_ID,
        to_wallet_id: OTHER_WALLET,
        amount: "100000",
        frequency: "weekly",
        next_run: "2027-01-02",
        remind_days_before: "1",
        auto_post: "on",
        active: "on",
      }),
    );
    // OTHER_WALLET belongs to another user -> rejected as target
    expect(transfer?.fields?.to_wallet_id).toMatch(/tidak ditemukan/i);
  });

  it("rejects a category that is archived or has the wrong type", async () => {
    setup();
    const wrongType = await createRecurringRule(undefined, validForm({ category_id: CAT_INCOME }));
    expect(wrongType?.fields?.category_id).toMatch(/pengeluaran/i);

    const archived = await createRecurringRule(undefined, validForm({ category_id: CAT_ARCHIVED }));
    expect(archived?.fields?.category_id).toMatch(/diarsipkan/i);
  });

  it("rejects unknown, archived, or other-user wallets", async () => {
    setup();
    const unknown = await createRecurringRule(undefined, validForm({ wallet_id: OTHER_WALLET }));
    expect(unknown?.fields?.wallet_id).toMatch(/tidak ditemukan/i);

    const archived = await createRecurringRule(undefined, validForm({ wallet_id: WALLET_ARCHIVED }));
    expect(archived?.fields?.wallet_id).toMatch(/diarsipkan/i);
  });

  it("validates amount, frequency, and date", async () => {
    setup();
    const bad = await createRecurringRule(
      undefined,
      validForm({ amount: "0", frequency: "yearly", next_run: "2026-02-31" }),
    );
    expect(bad?.fields?.amount).toEqual(expect.any(String));
    expect(bad?.fields?.frequency).toEqual(expect.any(String));
    expect(bad?.fields?.next_run).toEqual(expect.any(String));
  });

  it("maps a duplicate name to a friendly message", async () => {
    const failing = createFakeSupabase(baseTables(), {
      errors: [{ table: "recurring_rules", op: "insert", code: "23505" }],
    });
    state.current = { userId: USER_ID, supabase: failing.supabase };
    const res = await createRecurringRule(undefined, validForm());
    expect(res?.ok).toBeUndefined();
    expect(res?.message).toMatch(/sudah dipakai/i);
  });

  it("requires a session", async () => {
    const { fake } = setup();
    state.current = { userId: null, supabase: fake.supabase };
    const res = await createRecurringRule(undefined, validForm());
    expect(res?.message).toMatch(/sesi habis/i);
  });
});

describe("updateRecurringRule", () => {
  it("updates the owned rule", async () => {
    const { fake } = setup();
    const res = await updateRecurringRule(
      undefined,
      validForm({ id: RULE_ID, name: "Internet rumah", amount: "400000" }),
    );
    expect(res?.ok).toBe(true);
    expect(fake.tables.recurring_rules[0]).toMatchObject({
      name: "Internet rumah",
      next_run: "2027-01-05",
      frequency: "monthly",
    });
    expect(fake.tables.recurring_rules[0].template).toMatchObject({ amount: 400000 });
  });

  it("does not update a rule owned by someone else", async () => {
    const tables = baseTables();
    tables.recurring_rules[0].user_id = OTHER_USER;
    setup(tables);
    const res = await updateRecurringRule(undefined, validForm({ id: RULE_ID }));
    expect(res?.message).toMatch(/tidak ditemukan/i);
  });
});

describe("setRecurringRuleActive & deleteRecurringRule", () => {
  it("pauses and resumes a rule", async () => {
    const { fake } = setup();
    const paused = await setRecurringRuleActive(RULE_ID, false);
    expect(paused?.ok).toBe(true);
    expect(fake.tables.recurring_rules[0].active).toBe(false);

    const resumed = await setRecurringRuleActive(RULE_ID, true);
    expect(resumed?.ok).toBe(true);
    expect(fake.tables.recurring_rules[0].active).toBe(true);
  });

  it("deletes the rule", async () => {
    const { fake } = setup();
    const res = await deleteRecurringRule(RULE_ID);
    expect(res?.ok).toBe(true);
    expect(fake.tables.recurring_rules).toHaveLength(0);
  });

  it("rejects invalid ids", async () => {
    setup();
    expect((await setRecurringRuleActive("not-a-uuid", true))?.message).toMatch(/tidak ditemukan/i);
    expect((await deleteRecurringRule("not-a-uuid"))?.message).toMatch(/tidak ditemukan/i);
  });
});
