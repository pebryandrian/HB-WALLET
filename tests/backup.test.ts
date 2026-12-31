import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER = "99999999-9999-4999-8999-999999999999";
const WALLET_ID = "22222222-2222-4222-8222-222222222222";
const CAT_ID = "33333333-3333-4333-8333-333333333333";
const TX_ID = "44444444-4444-4444-8444-444444444444";

const state = vi.hoisted(() => ({ current: null as null | { userId: string | null; supabase: unknown } }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import { buildBackup } from "@/lib/backup/export";
import { restoreBackup } from "@/lib/backup/actions";
import type { BackupFile } from "@/lib/backup/schema";

function baseTables(): Record<string, Row[]> {
  return {
    wallets: [
      { id: WALLET_ID, user_id: USER_ID, name: "BCA", type: "bank", initial_balance: 100_000, color: null, archived: false },
      { id: "w-other", user_id: OTHER_USER, name: "Orang lain", type: "cash", initial_balance: 0, color: null, archived: false },
    ],
    categories: [
      { id: CAT_ID, user_id: USER_ID, name: "Makan", icon: "utensils", type: "expense", keywords: ["makan"], archived: false, sort_order: 1, bucket: "need" },
      { id: "c-other", user_id: OTHER_USER, name: "Lain", icon: "tag", type: "expense", keywords: [], archived: false, sort_order: 1, bucket: null },
    ],
    budgets: [
      { id: "b1", user_id: USER_ID, category_id: CAT_ID, month: "2026-12-01", amount: 1_000_000, rollover: false, mode: "fixed", bucket: null },
    ],
    transactions: [
      {
        id: TX_ID,
        user_id: USER_ID,
        wallet_id: WALLET_ID,
        to_wallet_id: null,
        category_id: CAT_ID,
        type: "expense",
        amount: 25_000,
        description: "Makan siang",
        note: null,
        date: "2026-12-05",
        recurring_id: null,
        deleted_at: null,
      },
      {
        id: "tx-deleted",
        user_id: USER_ID,
        wallet_id: WALLET_ID,
        to_wallet_id: null,
        category_id: CAT_ID,
        type: "expense",
        amount: 10_000,
        description: "Dihapus",
        note: null,
        date: "2026-12-06",
        recurring_id: null,
        deleted_at: "2026-12-07T00:00:00.000Z",
      },
      {
        id: "tx-other",
        user_id: OTHER_USER,
        wallet_id: "w-other",
        to_wallet_id: null,
        category_id: "c-other",
        type: "expense",
        amount: 5_000,
        description: "Rahasia",
        note: null,
        date: "2026-12-05",
        recurring_id: null,
        deleted_at: null,
      },
    ],
    goals: [
      { id: "g1", user_id: USER_ID, name: "Dana darurat", target_amount: 5_000_000, target_date: null, wallet_id: WALLET_ID, archived: false, saved_amount: 500_000, auto_save_amount: 500_000, auto_save_day: 10, auto_save_wallet_id: WALLET_ID, auto_save_last_month: null },
    ],
    debts: [
      { id: "d1", user_id: USER_ID, kind: "debt", counterparty: "Budi", amount: 100_000, due_date: null, settled_at: null, note: null },
    ],
    assets: [
      { id: "a1", user_id: USER_ID, name: "Emas", kind: "gold", value: 2_000_000, note: null, archived: false },
    ],
    recurring_rules: [
      {
        id: "r1",
        user_id: USER_ID,
        name: "Langganan",
        template: { type: "expense", wallet_id: WALLET_ID, category_id: CAT_ID, amount: 50_000, note: null },
        frequency: "monthly",
        next_run: "2027-01-01",
        last_run: null,
        remind_days_before: 1,
        auto_post: false,
        active: true,
      },
    ],
  };
}

function backupFile(): BackupFile {
  return {
    app: "hb-wallet",
    version: 1,
    exportedAt: "2026-12-31T00:00:00.000Z",
    data: {
      wallets: [
        { id: "old-wallet", name: "Tunai", type: "cash", initial_balance: 50_000, color: null, archived: false },
      ],
      categories: [
        { id: "old-cat", name: "Makan", icon: "utensils", type: "expense", keywords: [], archived: false, sort_order: 1, bucket: "need" },
      ],
      budgets: [
        { id: "old-budget", category_id: "old-cat", month: "2026-12-01", amount: 750_000, rollover: true, mode: "fixed", bucket: null },
      ],
      transactions: [
        {
          id: "old-tx",
          wallet_id: "old-wallet",
          to_wallet_id: null,
          category_id: "old-cat",
          type: "expense",
          amount: 20_000,
          description: "Kopi",
          note: null,
          date: "2026-12-10",
          recurring_id: null,
        },
      ],
      goals: [],
      debts: [],
      assets: [],
      recurring_rules: [],
    },
  };
}

function setup(tables = baseTables()) {
  const fake = createFakeSupabase(tables);
  state.current = { userId: USER_ID, supabase: fake.supabase };
  return fake;
}

beforeEach(() => {
  state.current = null;
});

describe("backup export", () => {
  it("collects only the signed-in user's active data", async () => {
    const fake = createFakeSupabase(baseTables());
    const backup = await buildBackup(fake.supabase as never, USER_ID);
    expect(backup.app).toBe("hb-wallet");
    expect(backup.version).toBe(1);
    expect(backup.data.wallets.map((w) => w.id)).toEqual([WALLET_ID]);
    expect(backup.data.categories.map((c) => c.id)).toEqual([CAT_ID]);
    expect(backup.data.transactions.map((t) => t.id)).toEqual([TX_ID]);
    expect(backup.data.budgets).toHaveLength(1);
    expect(backup.data.goals).toHaveLength(1);
    expect(backup.data.goals[0]).toMatchObject({
      saved_amount: 500_000,
      auto_save_amount: 500_000,
      auto_save_day: 10,
      auto_save_wallet_id: WALLET_ID,
    });
    expect(backup.data.debts).toHaveLength(1);
    expect(backup.data.assets).toHaveLength(1);
    expect(backup.data.recurring_rules[0].template.wallet_id).toBe(WALLET_ID);
  });

  it("still works before migration 0014 (no categories.bucket column)", async () => {
    const fake = createFakeSupabase(baseTables(), { missingBucketColumn: true });
    const backup = await buildBackup(fake.supabase as never, USER_ID);
    expect(backup.data.categories[0].bucket).toBeNull();
  });

  it("omits assets when the assets table does not exist yet", async () => {
    const fake = createFakeSupabase(baseTables(), { missingAssetsTable: true });
    const backup = await buildBackup(fake.supabase as never, USER_ID);
    expect(backup.data.assets).toEqual([]);
    expect(backup.data.wallets).toHaveLength(1);
  });
});

describe("restoreBackup", () => {
  it("replaces the user's data with remapped IDs while leaving other users untouched", async () => {
    const fake = setup();
    const res = await restoreBackup(JSON.stringify(backupFile()));
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/Data dipulihkan/);

    const ownWallets = fake.tables.wallets.filter((w) => w.user_id === USER_ID);
    expect(ownWallets).toHaveLength(1);
    expect(ownWallets[0].name).toBe("Tunai");
    expect(ownWallets[0].id).not.toBe("old-wallet");

    const ownCats = fake.tables.categories.filter((c) => c.user_id === USER_ID);
    expect(ownCats).toHaveLength(1);
    expect(ownCats[0].bucket).toBe("need");

    const ownBudgets = fake.tables.budgets.filter((b) => b.user_id === USER_ID);
    expect(ownBudgets).toHaveLength(1);
    expect(ownBudgets[0].category_id).toBe(ownCats[0].id);
    expect(ownBudgets[0].amount).toBe(750_000);
    expect(ownBudgets[0].id).not.toBe("old-budget");

    const ownTx = fake.tables.transactions.filter((t) => t.user_id === USER_ID);
    expect(ownTx).toHaveLength(1);
    expect(ownTx[0].wallet_id).toBe(ownWallets[0].id);
    expect(ownTx[0].category_id).toBe(ownCats[0].id);
    expect(ownTx[0].description).toBe("Kopi");

    // Old rows of the user are gone; the other user's rows survive.
    expect(fake.tables.wallets.some((w) => w.id === WALLET_ID)).toBe(false);
    expect(fake.tables.wallets.some((w) => w.user_id === OTHER_USER)).toBe(true);
    expect(fake.tables.transactions.some((t) => t.user_id === OTHER_USER)).toBe(true);
    expect(fake.tables.goals).toHaveLength(0);
    expect(fake.tables.debts).toHaveLength(0);
  });

  it("rejects malformed JSON, wrong versions, and missing sessions", async () => {
    const fake = setup();
    expect((await restoreBackup(""))?.message).toMatch(/kosong/i);
    expect((await restoreBackup("{bukan json"))?.message).toMatch(/JSON/i);
    expect((await restoreBackup(JSON.stringify({ version: 99, data: {} })))?.message).toMatch(/tidak dikenali/i);
    expect(
      (await restoreBackup(JSON.stringify({ ...backupFile(), version: 2 })))?.message,
    ).toMatch(/tidak dikenali/i);

    state.current = { userId: null, supabase: fake.supabase };
    expect((await restoreBackup(JSON.stringify(backupFile())))?.message).toMatch(/sesi habis/i);
  });

  it("remaps goal auto-save source wallets and resets the last processed month", async () => {
    const fake = setup();
    const file = backupFile();
    file.data.wallets.push({
      id: "old-wallet-2",
      name: "BCA",
      type: "bank",
      initial_balance: 0,
      color: null,
      archived: false,
    });
    file.data.goals.push({
      id: "old-goal",
      name: "Liburan",
      target_amount: 5_000_000,
      target_date: null,
      wallet_id: "old-wallet",
      archived: false,
      saved_amount: 100_000,
      auto_save_amount: 500_000,
      auto_save_day: 5,
      auto_save_wallet_id: "old-wallet-2",
    });
    const res = await restoreBackup(JSON.stringify(file));
    expect(res?.ok).toBe(true);

    const ownWallets = fake.tables.wallets.filter((w) => w.user_id === USER_ID);
    const ownGoals = fake.tables.goals.filter((g) => g.user_id === USER_ID);
    expect(ownGoals).toHaveLength(1);
    expect(ownGoals[0]).toMatchObject({
      name: "Liburan",
      auto_save_amount: 500_000,
      auto_save_day: 5,
      auto_save_last_month: null,
    });
    expect(ownGoals[0].wallet_id).toBe(ownWallets.find((w) => w.name === "Tunai")?.id);
    expect(ownGoals[0].auto_save_wallet_id).toBe(ownWallets.find((w) => w.name === "BCA")?.id);
  });

  it("skips rows whose parent references are missing in the backup", async () => {
    const fake = setup();
    const file = backupFile();
    file.data.transactions[0]!.wallet_id = "missing-wallet";
    file.data.budgets[0]!.category_id = "missing-category";
    const res = await restoreBackup(JSON.stringify(file));
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/0 transaksi/);
    expect(fake.tables.transactions.filter((t) => t.user_id === USER_ID)).toHaveLength(0);
    expect(fake.tables.budgets.filter((b) => b.user_id === USER_ID)).toHaveLength(0);
  });
});
