import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER = "99999999-9999-4999-8999-999999999999";
const WALLET_ID = "22222222-2222-4222-8222-222222222222";
const WALLET_USED = "33333333-3333-4333-8333-333333333333";
const WALLET_OTHER = "44444444-4444-4444-8444-444444444444";
const CAT_EXPENSE = "55555555-5555-4555-8555-555555555555";
const CAT_INCOME = "66666666-6666-4666-8666-666666666666";
const CAT_USED = "77777777-7777-4777-8777-777777777777";
const CAT_BUDGETED = "88888888-8888-4888-8888-888888888888";
const CAT_OTHER = "99999999-9999-4999-8999-999999999998";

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
  createWallet,
  deleteWallet,
  setWalletArchived,
  updateWallet,
} from "@/lib/wallets/actions";
import {
  createCategory,
  deleteCategory,
  setCategoryArchived,
  updateCategory,
} from "@/lib/categories/actions";
import {
  applyBucketBudgetTemplate,
  deleteCategoryBudget,
  saveBucketRule,
  saveCategoryBudget,
  saveTotalBudget,
} from "@/lib/budgets/actions";

function baseTables(): Record<string, Row[]> {
  return {
    profiles: [{ id: USER_ID, month_start_day: 1, full_name: "Hasna" }],
    wallets: [
      { id: WALLET_ID, user_id: USER_ID, name: "BCA", type: "bank", initial_balance: 100_000, archived: false },
      { id: WALLET_USED, user_id: USER_ID, name: "Tunai", type: "cash", initial_balance: 0, archived: false },
      { id: WALLET_OTHER, user_id: OTHER_USER, name: "Punya orang", type: "cash", initial_balance: 0, archived: false },
    ],
    categories: [
      { id: CAT_EXPENSE, user_id: USER_ID, name: "Makan", icon: "utensils", type: "expense", archived: false },
      { id: CAT_INCOME, user_id: USER_ID, name: "Gaji", icon: "banknote", type: "income", archived: false },
      { id: CAT_USED, user_id: USER_ID, name: "Dipakai", icon: "tag", type: "expense", archived: false },
      { id: CAT_BUDGETED, user_id: USER_ID, name: "Ada budget", icon: "tag", type: "expense", archived: false },
      { id: CAT_OTHER, user_id: OTHER_USER, name: "Rahasia", icon: "tag", type: "expense", archived: false },
    ],
    transactions: [
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", user_id: USER_ID, wallet_id: WALLET_USED, to_wallet_id: null, category_id: CAT_USED, type: "expense", amount: 1000, description: "x", date: "2026-05-01", deleted_at: null },
      { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", user_id: USER_ID, wallet_id: WALLET_ID, to_wallet_id: WALLET_USED, category_id: null, type: "transfer", amount: 1000, description: "transfer", date: "2026-05-01", deleted_at: null },
    ],
    budgets: [
      { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", user_id: USER_ID, category_id: CAT_BUDGETED, month: "2026-05-01", amount: 300_000, rollover: false },
      { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", user_id: USER_ID, category_id: null, month: "2026-05-01", amount: 3_000_000, rollover: false },
    ],
  };
}

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

function setup(tables = baseTables(), errors: Parameters<typeof createFakeSupabase>[1] = {}) {
  const fake = createFakeSupabase(tables, errors);
  state.current = { userId: USER_ID, supabase: fake.supabase };
  return fake;
}

beforeEach(() => {
  state.current = null;
});

describe("wallet actions", () => {
  it("creates a wallet for the session user", async () => {
    const fake = setup();
    const res = await createWallet(undefined, form({ name: "GoPay", type: "ewallet", initial_balance: "50000", color: "#ff0000" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.wallets.at(-1)).toMatchObject({ user_id: USER_ID, name: "GoPay", type: "ewallet", initial_balance: 50_000, color: "#ff0000" });
  });

  it("validates wallet input", async () => {
    setup();
    const res = await createWallet(undefined, form({ name: "", type: "gold", initial_balance: "1.5", color: "red" }));
    expect(res?.fields).toMatchObject({ name: expect.any(String), type: expect.any(String), initial_balance: expect.any(String), color: expect.any(String) });
  });

  it("requires a session", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await createWallet(undefined, form({ name: "X", type: "cash", initial_balance: "0" })))?.message).toMatch(/sesi habis/i);
    expect((await updateWallet(undefined, form({ id: WALLET_ID, name: "X", type: "cash", initial_balance: "0" })))?.message).toMatch(/sesi habis/i);
    expect((await setWalletArchived(WALLET_ID, true))?.message).toMatch(/sesi habis/i);
    expect((await deleteWallet(WALLET_ID))?.message).toMatch(/sesi habis/i);
  });

  it("rejects malformed ids as not found", async () => {
    const fake = setup();
    expect((await updateWallet(undefined, form({ id: "bad", name: "X", type: "cash", initial_balance: "0" })))?.message).toBe("Dompet tidak ditemukan.");
    expect((await setWalletArchived("bad", true))?.message).toBe("Dompet tidak ditemukan.");
    expect((await deleteWallet("bad"))?.message).toBe("Dompet tidak ditemukan.");
    expect(fake.tables.wallets).toHaveLength(3);
  });

  it("cannot update or archive another user's wallet", async () => {
    const fake = setup();
    expect((await updateWallet(undefined, form({ id: WALLET_OTHER, name: "Hacked", type: "cash", initial_balance: "0" })))?.message).toBe("Dompet tidak ditemukan.");
    expect((await setWalletArchived(WALLET_OTHER, true))?.message).toBe("Dompet tidak ditemukan.");
    expect(fake.tables.wallets.find((w) => w.id === WALLET_OTHER)).toMatchObject({ name: "Punya orang", archived: false });
  });

  it("updates and archives an owned wallet", async () => {
    const fake = setup();
    expect((await updateWallet(undefined, form({ id: WALLET_ID, name: "BCA Utama", type: "bank", initial_balance: "150000" })))?.ok).toBe(true);
    expect(fake.tables.wallets.find((w) => w.id === WALLET_ID)).toMatchObject({ name: "BCA Utama", initial_balance: 150_000 });
    expect((await setWalletArchived(WALLET_ID, true))?.ok).toBe(true);
    expect(fake.tables.wallets.find((w) => w.id === WALLET_ID)?.archived).toBe(true);
  });

  it("refuses to delete a wallet used by a transaction or transfer", async () => {
    const fake = setup();
    const resAsSource = await deleteWallet(WALLET_USED);
    expect(resAsSource?.ok).toBeUndefined();
    expect(resAsSource?.message).toMatch(/dipakai di 2 transaksi/);
    const resAsTarget = await deleteWallet(WALLET_USED);
    expect(resAsTarget?.message).toMatch(/dipakai/);
    expect(fake.tables.wallets.find((w) => w.id === WALLET_USED)).toBeDefined();
  });

  it("deletes an unused owned wallet and not another user's", async () => {
    const fake = setup();
    expect((await deleteWallet(WALLET_OTHER))?.message).toBe("Dompet tidak ditemukan.");
    expect(fake.tables.wallets.find((w) => w.id === WALLET_OTHER)).toBeDefined();
    // Add an unused owned wallet on the fly.
    fake.tables.wallets.push({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", user_id: USER_ID, name: "Kosong", type: "cash", initial_balance: 0, archived: false });
    const res = await deleteWallet("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee");
    expect(res?.ok).toBe(true);
    expect(fake.tables.wallets.find((w) => w.id === "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee")).toBeUndefined();
  });

  it("maps delete failures to a safe message", async () => {
    const fake = setup(baseTables(), { errors: [{ table: "wallets", op: "delete", code: "23503", message: "violates foreign key constraint" }] });
    fake.tables.wallets.push({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", user_id: USER_ID, name: "Kosong", type: "cash", initial_balance: 0, archived: false });
    const res = await deleteWallet("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee");
    expect(res?.message).toBe("Data ini masih dipakai di data lain.");
  });

  it("surfaces insert errors without leaking raw text", async () => {
    setup(baseTables(), { errors: [{ table: "wallets", op: "insert", code: "23514", message: "check constraint violated" }] });
    const res = await createWallet(undefined, form({ name: "X", type: "cash", initial_balance: "0" }));
    expect(res?.message).toBe("Data tidak memenuhi aturan. Periksa lagi isiannya.");
  });
});

describe("category actions", () => {
  it("creates, updates, archives, and deletes an unused owned category", async () => {
    const fake = setup();
    const created = await createCategory(undefined, form({ name: "Kopi", icon: "coffee", type: "expense" }));
    expect(created?.ok).toBe(true);
    const createdId = fake.tables.categories.at(-1)!.id as string;
    expect((await updateCategory(undefined, form({ id: createdId, name: "Kopi & Jajan", icon: "coffee", type: "expense" })))?.ok).toBe(true);
    expect((await setCategoryArchived(createdId, true))?.ok).toBe(true);
    expect(fake.tables.categories.find((c) => c.id === createdId)).toMatchObject({ name: "Kopi & Jajan", archived: true });
    expect((await deleteCategory(createdId))?.ok).toBe(true);
    expect(fake.tables.categories.find((c) => c.id === createdId)).toBeUndefined();
  });

  it("validates category input", async () => {
    setup();
    const res = await createCategory(undefined, form({ name: "", icon: "", type: "transfer" }));
    expect(res?.fields).toMatchObject({ name: expect.any(String), type: expect.any(String) });
  });

  it("requires a session", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await createCategory(undefined, form({ name: "X", type: "expense" })))?.message).toMatch(/sesi habis/i);
    expect((await updateCategory(undefined, form({ id: CAT_EXPENSE, name: "X", type: "expense" })))?.message).toMatch(/sesi habis/i);
    expect((await setCategoryArchived(CAT_EXPENSE, true))?.message).toMatch(/sesi habis/i);
    expect((await deleteCategory(CAT_EXPENSE))?.message).toMatch(/sesi habis/i);
  });

  it("rejects malformed ids and foreign categories", async () => {
    const fake = setup();
    expect((await updateCategory(undefined, form({ id: "bad", name: "X", type: "expense" })))?.message).toBe("Kategori tidak ditemukan.");
    expect((await deleteCategory("bad"))?.message).toBe("Kategori tidak ditemukan.");
    expect((await updateCategory(undefined, form({ id: CAT_OTHER, name: "Hacked", type: "expense" })))?.message).toBe("Kategori tidak ditemukan.");
    expect((await setCategoryArchived(CAT_OTHER, true))?.message).toBe("Kategori tidak ditemukan.");
    expect((await deleteCategory(CAT_OTHER))?.message).toBe("Kategori tidak ditemukan.");
    expect(fake.tables.categories.find((c) => c.id === CAT_OTHER)?.name).toBe("Rahasia");
  });

  it("refuses to delete a category used by transactions or budgets", async () => {
    setup();
    expect((await deleteCategory(CAT_USED))?.message).toMatch(/dipakai di 1 transaksi/i);
    expect((await deleteCategory(CAT_BUDGETED))?.message).toMatch(/masih punya budget/i);
  });

  it("maps database errors safely", async () => {
    setup(baseTables(), { errors: [{ table: "categories", op: "delete", code: "23503", message: "fk violation public.categories" }] });
    const fakeTables = baseTables();
    fakeTables.categories.push({ id: "ffffffff-ffff-4fff-8fff-ffffffffffff", user_id: USER_ID, name: "Baru", icon: "tag", type: "expense", archived: false });
    setup(fakeTables, { errors: [{ table: "categories", op: "delete", code: "23503" }] });
    const res = await deleteCategory("ffffffff-ffff-4fff-8fff-ffffffffffff");
    expect(res?.message).toBe("Data ini masih dipakai di data lain.");
  });

  it("saves the 50/30/20 bucket for expense categories and clears it for income", async () => {
    const fake = setup();
    const created = await createCategory(undefined, form({ name: "Kopi", icon: "coffee", type: "expense", bucket: "want" }));
    expect(created?.ok).toBe(true);
    const createdId = fake.tables.categories.at(-1)!.id as string;
    expect(fake.tables.categories.find((c) => c.id === createdId)).toMatchObject({ bucket: "want" });

    // Switching a category to income drops the bucket even if the form still posts one.
    expect((await updateCategory(undefined, form({ id: createdId, name: "Kopi", icon: "coffee", type: "income", bucket: "want" })))?.ok).toBe(true);
    expect(fake.tables.categories.find((c) => c.id === createdId)).toMatchObject({ type: "income", bucket: null });

    // Clearing the bucket back to "Belum" sends an empty string.
    expect((await updateCategory(undefined, form({ id: CAT_EXPENSE, name: "Makan", icon: "utensils", type: "expense", bucket: "need" })))?.ok).toBe(true);
    expect(fake.tables.categories.find((c) => c.id === CAT_EXPENSE)).toMatchObject({ bucket: "need" });
    expect((await updateCategory(undefined, form({ id: CAT_EXPENSE, name: "Makan", icon: "utensils", type: "expense", bucket: "" })))?.ok).toBe(true);
    expect(fake.tables.categories.find((c) => c.id === CAT_EXPENSE)).toMatchObject({ bucket: null });
  });

  it("rejects an unknown bucket value", async () => {
    const fake = setup();
    const res = await createCategory(undefined, form({ name: "Kopi", icon: "coffee", type: "expense", bucket: "emergency" }));
    expect(res?.fields?.bucket).toEqual(expect.any(String));
    expect(fake.tables.categories.some((c) => c.name === "Kopi")).toBe(false);
  });

  it("still saves categories when migration 0014 is not applied yet", async () => {
    const fake = setup(baseTables(), { missingBucketColumn: true });
    const created = await createCategory(undefined, form({ name: "Kopi", icon: "coffee", type: "expense", bucket: "want" }));
    expect(created?.ok).toBe(true);
    expect(created?.message).toMatch(/0014/);
    expect(fake.tables.categories.find((c) => c.name === "Kopi")).toMatchObject({ type: "expense" });

    const updated = await updateCategory(undefined, form({ id: CAT_EXPENSE, name: "Makan Baru", icon: "utensils", type: "expense", bucket: "need" }));
    expect(updated?.ok).toBe(true);
    expect(fake.tables.categories.find((c) => c.id === CAT_EXPENSE)).toMatchObject({ name: "Makan Baru" });
  });
});

describe("budget actions", () => {
  it("saves a total budget for the posted month: insert when absent", async () => {
    const fake = setup();
    const res = await saveTotalBudget(undefined, form({ month: "2026-06-01", amount: "2500000", rollover: "on" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.budgets.find((b) => b.month === "2026-06-01" && b.category_id === null)).toMatchObject({ amount: 2_500_000, rollover: true, user_id: USER_ID });
  });

  it("updates an existing total budget for the posted month", async () => {
    const fake = setup();
    const res = await saveTotalBudget(undefined, form({ month: "2026-05-01", amount: "3200000" }));
    expect(res?.ok).toBe(true);
    const rows = fake.tables.budgets.filter((b) => b.month === "2026-05-01" && b.category_id === null);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount: 3_200_000, rollover: false });
  });

  it("validates the budget amount", async () => {
    setup();
    const res = await saveTotalBudget(undefined, form({ month: "2026-05-01", amount: "500" }));
    expect(res?.fields?.amount).toEqual(expect.any(String));
  });

  it("requires a session for budget actions", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await saveTotalBudget(undefined, form({ month: "2026-05-01", amount: "100000" })))?.message).toMatch(/sesi habis/i);
    expect((await saveCategoryBudget(undefined, form({ category_id: CAT_EXPENSE, month: "2026-05-01", amount: "100000" })))?.message).toMatch(/sesi habis/i);
    expect((await deleteCategoryBudget("cccccccc-cccc-4ccc-8ccc-cccccccccccc"))?.message).toMatch(/sesi habis/i);
  });

  it("reports a conflict on unique violations instead of crashing", async () => {
    setup(baseTables(), {
      errors: [
        { table: "budgets", op: "insert", code: "23505" },
      ],
    });
    const res = await saveTotalBudget(undefined, form({ month: "2026-06-01", amount: "100000" }));
    expect(res?.message).toMatch(/baru saja diubah/i);
  });

  it("saves a category budget only for the user's active expense category", async () => {
    const fake = setup();
    expect((await saveCategoryBudget(undefined, form({ category_id: CAT_INCOME, month: "2026-05-01", amount: "100000" })))?.fields?.category_id).toMatch(/pengeluaran/i);
    expect((await saveCategoryBudget(undefined, form({ category_id: CAT_OTHER, month: "2026-05-01", amount: "100000" })))?.fields?.category_id).toBe("Kategori tidak ditemukan");
    expect((await saveCategoryBudget(undefined, form({ category_id: "", month: "2026-05-01", amount: "100000" })))?.fields?.category_id).toBe("Pilih kategori");
    expect((await saveCategoryBudget(undefined, form({ category_id: CAT_EXPENSE, month: "2026-05-01", amount: "100000" })))?.ok).toBe(true);
    expect(fake.tables.budgets.find((b) => b.category_id === CAT_EXPENSE && b.month === "2026-05-01")).toMatchObject({ amount: 100_000 });
  });

  it("deletes only owned category budgets, never total budgets or foreign rows", async () => {
    const fake = setup();
    expect((await deleteCategoryBudget("bad"))?.message).toBe("Budget tidak ditemukan.");
    expect((await deleteCategoryBudget("dddddddd-dddd-4ddd-8ddd-dddddddddddd"))?.message).toBe("Budget tidak ditemukan.");
    expect(fake.tables.budgets.find((b) => b.id === "dddddddd-dddd-4ddd-8ddd-dddddddddddd")).toBeDefined();
    expect((await deleteCategoryBudget("cccccccc-cccc-4ccc-8ccc-cccccccccccc"))?.ok).toBe(true);
    expect(fake.tables.budgets.find((b) => b.id === "cccccccc-cccc-4ccc-8ccc-cccccccccccc")).toBeUndefined();
  });

  it("saves 50/30/20 ratios into profiles.meta while keeping other meta keys", async () => {
    const tables = baseTables();
    tables.profiles[0] = {
      ...tables.profiles[0],
      meta: { themeChosen: true, notifPrefs: { budget: true, daily: false, recurring: true } },
    };
    const fake = setup(tables);
    const res = await saveBucketRule(undefined, form({ need: "60", want: "25", saving: "15" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.profiles[0].meta).toMatchObject({
      themeChosen: true,
      notifPrefs: { budget: true, daily: false, recurring: true },
      bucketRule: { need: 60, want: 25, saving: 15 },
    });
  });

  it("rejects 50/30/20 ratios that do not add up to 100", async () => {
    const fake = setup();
    const res = await saveBucketRule(undefined, form({ need: "50", want: "30", saving: "30" }));
    expect(res?.fields?._form).toMatch(/100%/);
    expect(fake.tables.profiles[0].meta).toBeUndefined();
  });

  it("requires a session for saveBucketRule", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await saveBucketRule(undefined, form({ need: "50", want: "30", saving: "20" })))?.message).toMatch(/sesi habis/i);
  });

  it("applies the 50/30/20 template: creates category budgets + total without overwriting existing", async () => {
    const tables = baseTables();
    tables.profiles[0] = { ...tables.profiles[0], meta: {} };
    tables.categories = [
      { id: CAT_EXPENSE, user_id: USER_ID, name: "Makan", icon: "utensils", type: "expense", archived: false, bucket: "need" },
      { id: CAT_INCOME, user_id: USER_ID, name: "Gaji", icon: "banknote", type: "income", archived: false, bucket: null },
      { id: CAT_USED, user_id: USER_ID, name: "Hiburan", icon: "gamepad-2", type: "expense", archived: false, bucket: "want" },
      { id: CAT_BUDGETED, user_id: USER_ID, name: "Sudah ada", icon: "tag", type: "expense", archived: false, bucket: "need" },
      { id: CAT_OTHER, user_id: OTHER_USER, name: "Rahasia", icon: "tag", type: "expense", archived: false, bucket: "need" },
    ];
    tables.transactions = [
      { id: "tx-income", user_id: USER_ID, wallet_id: WALLET_ID, category_id: CAT_INCOME, type: "income", amount: 10_000_000, date: "2026-06-05", deleted_at: null },
    ];
    tables.budgets = [
      { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", user_id: USER_ID, category_id: CAT_BUDGETED, month: "2026-06-01", amount: 300_000, rollover: false },
    ];
    const fake = setup(tables);
    const res = await applyBucketBudgetTemplate(undefined, form({ month: "2026-06-01" }));
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/2 budget kategori/);
    // Makan (need) = 50% × 10jt = 5jt; Hiburan (want) = 30% × 10jt = 3jt.
    const created = fake.tables.budgets.filter((b) => b.month === "2026-06-01");
    expect(created.find((b) => b.category_id === CAT_EXPENSE)?.amount).toBe(5_000_000);
    expect(created.find((b) => b.category_id === CAT_USED)?.amount).toBe(3_000_000);
    // Existing category budget is untouched; no category budget for income/other users.
    expect(created.filter((b) => b.category_id === CAT_BUDGETED)).toHaveLength(1);
    expect(created.filter((b) => b.category_id === CAT_BUDGETED)[0].amount).toBe(300_000);
    expect(created.find((b) => b.category_id === CAT_INCOME)).toBeUndefined();
    expect(created.find((b) => b.category_id === CAT_OTHER)).toBeUndefined();
    // Total budget = income − saving = 80% × 10jt = 8jt.
    expect(created.find((b) => b.category_id === null)?.amount).toBe(8_000_000);
  });

  it("skips the template message when there is no income or no session", async () => {
    const fake = setup();
    const res = await applyBucketBudgetTemplate(undefined, form({ month: "2026-05-01" }));
    expect(res?.ok).toBeUndefined();
    expect(res?.message).toMatch(/Belum ada pemasukan/);
    state.current = { userId: null, supabase: fake.supabase };
    expect((await applyBucketBudgetTemplate(undefined, form({ month: "2026-05-01" })))?.message).toMatch(/sesi habis/i);
  });

  it("explains when migration 0014 is missing while applying the template", async () => {
    const tables = baseTables();
    tables.transactions = [
      { id: "tx-income", user_id: USER_ID, wallet_id: WALLET_ID, category_id: CAT_INCOME, type: "income", amount: 10_000_000, date: "2026-05-05", deleted_at: null },
    ];
    const fake = createFakeSupabase(tables, { missingBucketColumn: true });
    state.current = { userId: USER_ID, supabase: fake.supabase };
    const res = await applyBucketBudgetTemplate(undefined, form({ month: "2026-05-01" }));
    expect(res?.message).toMatch(/migrasi 0014/i);
  });
});
