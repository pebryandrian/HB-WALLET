import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER = "99999999-9999-4999-8999-999999999999";
const GOAL_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GOAL_FOREIGN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const WALLET_ID = "22222222-2222-4222-8222-222222222222";
const WALLET_FOREIGN = "33333333-3333-4333-8333-333333333333";
const DEBT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const DEBT_FOREIGN = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const RECEIVABLE_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const WALLET_SOURCE = "44444444-4444-4444-8444-444444444444";
const WALLET_ARCHIVED = "88888888-8888-4888-8888-888888888888";
const EXPENSE_CAT = "55555555-5555-4555-8555-555555555555";
const INCOME_CAT = "66666666-6666-4666-8666-666666666666";
const FOREIGN_CAT = "77777777-7777-4777-8777-777777777777";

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
  createGoal,
  deleteGoal,
  depositGoal,
  runGoalAutoSaveNow,
  setGoalArchived,
  updateGoal,
} from "@/lib/goals/actions";
import { createDebt, deleteDebt, setDebtSettled, settleDebt, updateDebt } from "@/lib/debts/actions";
import { getGoalsPageData } from "@/lib/data/goals";
import { getDebts, getDebtsPageData } from "@/lib/data/debts";

function baseTables(): Record<string, Row[]> {
  return {
    wallets: [
      { id: WALLET_ID, user_id: USER_ID, name: "BCA", archived: false },
      { id: WALLET_SOURCE, user_id: USER_ID, name: "Tunai", archived: false },
      { id: WALLET_FOREIGN, user_id: OTHER_USER, name: "Lain", archived: false },
    ],
    categories: [
      { id: EXPENSE_CAT, user_id: USER_ID, name: "Pelunasan utang", type: "expense", archived: false },
      { id: INCOME_CAT, user_id: USER_ID, name: "Terima piutang", type: "income", archived: false },
      { id: FOREIGN_CAT, user_id: OTHER_USER, name: "Rahasia", type: "expense", archived: false },
    ],
    transactions: [],
    goals: [
      {
        id: GOAL_ID,
        user_id: USER_ID,
        name: "Dana darurat",
        target_amount: 5_000_000,
        target_date: "2027-06-01",
        wallet_id: WALLET_ID,
        archived: false,
        saved_amount: 1_000_000,
        auto_save_amount: 0,
        auto_save_day: 1,
        auto_save_wallet_id: null,
        auto_save_last_month: null,
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: GOAL_FOREIGN,
        user_id: OTHER_USER,
        name: "Punya orang lain",
        target_amount: 1_000_000,
        saved_amount: 0,
        target_date: null,
        wallet_id: null,
        archived: false,
        auto_save_amount: 0,
        auto_save_day: 1,
        auto_save_wallet_id: null,
        auto_save_last_month: null,
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ],
    debts: [
      {
        id: DEBT_ID,
        user_id: USER_ID,
        kind: "debt",
        counterparty: "Budi",
        amount: 100_000,
        due_date: "2027-01-10",
        settled_at: null,
        note: null,
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: DEBT_FOREIGN,
        user_id: OTHER_USER,
        kind: "receivable",
        counterparty: "Rahasia",
        amount: 500_000,
        due_date: null,
        settled_at: null,
        note: null,
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ],
  };
}

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

function setup(
  tables: Record<string, Row[]> = baseTables(),
  options: Parameters<typeof createFakeSupabase>[1] = {},
) {
  const fake = createFakeSupabase(tables, options);
  state.current = { userId: USER_ID, supabase: fake.supabase };
  return fake;
}

beforeEach(() => {
  state.current = null;
});

const validGoal = (overrides: Record<string, string> = {}) =>
  form({
    name: "Laptop baru",
    target_amount: "12000000",
    target_date: "2027-06-30",
    wallet_id: WALLET_ID,
    ...overrides,
  });

describe("goal actions", () => {

  it("creates a goal with saved_amount 0", async () => {
    const fake = setup();
    const res = await createGoal(undefined, validGoal());
    expect(res?.ok).toBe(true);
    expect(fake.tables.goals.at(-1)).toMatchObject({
      user_id: USER_ID,
      name: "Laptop baru",
      target_amount: 12_000_000,
      saved_amount: 0,
      target_date: "2027-06-30",
      wallet_id: WALLET_ID,
    });
  });

  it("accepts an optional deadline and wallet", async () => {
    const fake = setup();
    const res = await createGoal(undefined, validGoal({ target_date: "", wallet_id: "" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.goals.at(-1)).toMatchObject({ target_date: null, wallet_id: null });
  });

  it("rejects invalid input and another user's wallet", async () => {
    setup();
    const bad = await createGoal(undefined, validGoal({ name: "", target_amount: "500", target_date: "2026-02-31" }));
    expect(bad?.fields?.name).toEqual(expect.any(String));
    expect(bad?.fields?.target_amount).toEqual(expect.any(String));
    expect(bad?.fields?.target_date).toEqual(expect.any(String));

    const foreign = await createGoal(undefined, validGoal({ wallet_id: WALLET_FOREIGN }));
    expect(foreign?.fields?.wallet_id).toMatch(/tidak ditemukan/i);
  });

  it("updates an owned goal and never touches another user's goal", async () => {
    const fake = setup();
    const res = await updateGoal(undefined, validGoal({ id: GOAL_ID, name: "Dana darurat 6x", target_amount: "6000000" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)).toMatchObject({
      name: "Dana darurat 6x",
      target_amount: 6_000_000,
      saved_amount: 1_000_000,
    });

    const foreign = await updateGoal(undefined, validGoal({ id: GOAL_FOREIGN }));
    expect(foreign?.message).toMatch(/tidak ditemukan/i);
    expect(fake.tables.goals.find((g) => g.id === GOAL_FOREIGN)?.name).toBe("Punya orang lain");
  });

  it("adds deposits and clamps them between 0 and the target", async () => {
    const fake = setup();
    const up = await depositGoal(GOAL_ID, 500_000);
    expect(up?.ok).toBe(true);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)?.saved_amount).toBe(1_500_000);

    // Reduce, not below zero.
    await depositGoal(GOAL_ID, -9_000_000);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)?.saved_amount).toBe(0);

    // Add more than the target, clamped to the target.
    await depositGoal(GOAL_ID, 99_000_000);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)?.saved_amount).toBe(5_000_000);
  });

  it("rejects invalid deposit ids/amounts and foreign goals", async () => {
    const fake = setup();
    expect((await depositGoal("not-a-uuid", 1000))?.message).toMatch(/tidak ditemukan/i);
    expect((await depositGoal(GOAL_ID, 0))?.message).toEqual(expect.any(String));
    const foreign = await depositGoal(GOAL_FOREIGN, 50_000);
    expect(foreign?.message).toMatch(/tidak ditemukan/i);
    expect(fake.tables.goals.find((g) => g.id === GOAL_FOREIGN)?.saved_amount).toBe(0);
  });

  it("archives, restores, and deletes owned goals only", async () => {
    const fake = setup();
    expect((await setGoalArchived(GOAL_ID, true))?.ok).toBe(true);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)?.archived).toBe(true);
    expect((await setGoalArchived(GOAL_FOREIGN, true))?.message).toMatch(/tidak ditemukan/i);

    expect((await deleteGoal(GOAL_ID))?.ok).toBe(true);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)).toBeUndefined();
    expect((await deleteGoal(GOAL_FOREIGN))?.message).toMatch(/tidak ditemukan/i);
    expect(fake.tables.goals.find((g) => g.id === GOAL_FOREIGN)).toBeDefined();
  });

  it("requires a session", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await createGoal(undefined, validGoal()))?.message).toMatch(/sesi habis/i);
    expect((await depositGoal(GOAL_ID, 1000))?.message).toMatch(/sesi habis/i);
  });

  it("records a transfer when depositing into a wallet-linked goal from a source wallet", async () => {
    const fake = setup();
    const res = await depositGoal(GOAL_ID, 500_000, { sourceWalletId: WALLET_SOURCE });
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/transfer dari Tunai/);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)?.saved_amount).toBe(1_500_000);
    expect(fake.tables.transactions).toHaveLength(1);
    expect(fake.tables.transactions[0]).toMatchObject({
      user_id: USER_ID,
      type: "transfer",
      wallet_id: WALLET_SOURCE,
      to_wallet_id: WALLET_ID,
      category_id: null,
      amount: 500_000,
      description: "Setoran tujuan: Dana darurat",
    });
    expect(fake.tables.transactions[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("clamps to the target and records a reverse transfer when reducing", async () => {
    const fake = setup();
    // Sisa target 4jt; setoran 9jt hanya menambah 4jt dan transfer mengikuti nilai yang benar-benar masuk.
    const res = await depositGoal(GOAL_ID, 9_000_000, { sourceWalletId: WALLET_SOURCE });
    expect(res?.ok).toBe(true);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)?.saved_amount).toBe(5_000_000);
    expect(fake.tables.transactions.at(-1)).toMatchObject({
      amount: 4_000_000,
      wallet_id: WALLET_SOURCE,
      to_wallet_id: WALLET_ID,
    });

    const reduced = await depositGoal(GOAL_ID, -250_000, { sourceWalletId: WALLET_SOURCE });
    expect(reduced?.ok).toBe(true);
    expect(reduced?.message).toMatch(/transfer balik ke Tunai/);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)?.saved_amount).toBe(4_750_000);
    expect(fake.tables.transactions.at(-1)).toMatchObject({
      amount: 250_000,
      wallet_id: WALLET_ID,
      to_wallet_id: WALLET_SOURCE,
      description: "Kurangi setoran tujuan: Dana darurat",
    });
  });

  it("keeps the progress-only behavior without a source wallet and rejects invalid sources", async () => {
    const fake = setup();
    const plain = await depositGoal(GOAL_ID, 200_000);
    expect(plain?.ok).toBe(true);
    expect(fake.tables.transactions).toHaveLength(0);

    expect((await depositGoal(GOAL_ID, 100_000, { sourceWalletId: WALLET_ID }))?.message).toMatch(/berbeda/i);
    expect((await depositGoal(GOAL_ID, 100_000, { sourceWalletId: WALLET_FOREIGN }))?.message).toMatch(/tidak ditemukan/i);
    expect(fake.tables.transactions).toHaveLength(0);

    // Tanpa dompet tertaut, transfer ditolak dan progres tidak berubah.
    fake.tables.goals.find((g) => g.id === GOAL_ID)!.wallet_id = null;
    const unlinked = await depositGoal(GOAL_ID, 100_000, { sourceWalletId: WALLET_SOURCE });
    expect(unlinked?.message).toMatch(/tautkan tujuan/i);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)?.saved_amount).toBe(1_200_000);
    expect(fake.tables.transactions).toHaveLength(0);
  });

  it("stores the deposit description in note when migration 0006 is not applied", async () => {
    const fake = setup(baseTables(), { missingDescriptionColumn: true });
    const res = await depositGoal(GOAL_ID, 500_000, { sourceWalletId: WALLET_SOURCE });
    expect(res?.ok).toBe(true);
    expect(fake.tables.transactions.at(-1)).toMatchObject({
      note: "Setoran tujuan: Dana darurat",
    });
    expect(fake.tables.transactions.at(-1)).not.toHaveProperty("description");
  });
});

describe("debt actions", () => {
  const validDebt = (overrides: Record<string, string> = {}) =>
    form({
      kind: "receivable",
      counterparty: "Ani",
      amount: "250000",
      due_date: "2027-01-15",
      note: "Pinjam buat tiket",
      ...overrides,
    });

  it("creates a debt/receivable record", async () => {
    const fake = setup();
    const res = await createDebt(undefined, validDebt());
    expect(res?.ok).toBe(true);
    expect(fake.tables.debts.at(-1)).toMatchObject({
      user_id: USER_ID,
      kind: "receivable",
      counterparty: "Ani",
      amount: 250_000,
      due_date: "2027-01-15",
      note: "Pinjam buat tiket",
      settled_at: null,
    });
  });

  it("validates kind, party, amount, date, and note", async () => {
    setup();
    const bad = await createDebt(
      undefined,
      validDebt({ kind: "utang", counterparty: "", amount: "0", due_date: "2026-02-31", note: "x".repeat(201) }),
    );
    expect(bad?.fields?.kind).toEqual(expect.any(String));
    expect(bad?.fields?.counterparty).toEqual(expect.any(String));
    expect(bad?.fields?.amount).toEqual(expect.any(String));
    expect(bad?.fields?.due_date).toEqual(expect.any(String));
    expect(bad?.fields?.note).toEqual(expect.any(String));
  });

  it("updates an owned debt and ignores foreign rows", async () => {
    const fake = setup();
    const res = await updateDebt(undefined, validDebt({ id: DEBT_ID, kind: "debt", counterparty: "Budi Santoso", amount: "150000" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.debts.find((d) => d.id === DEBT_ID)).toMatchObject({
      kind: "debt",
      counterparty: "Budi Santoso",
      amount: 150_000,
    });
    expect(fake.tables.debts.find((d) => d.id === DEBT_FOREIGN)).toMatchObject({ counterparty: "Rahasia" });

    const foreign = await updateDebt(undefined, validDebt({ id: DEBT_FOREIGN }));
    expect(foreign?.message).toMatch(/tidak ditemukan/i);
  });

  it("toggles settled state and deletes owned rows only", async () => {
    const fake = setup();
    expect((await setDebtSettled(DEBT_ID, true))?.ok).toBe(true);
    expect(fake.tables.debts.find((d) => d.id === DEBT_ID)?.settled_at).toEqual(expect.any(String));
    expect((await setDebtSettled(DEBT_ID, false))?.ok).toBe(true);
    expect(fake.tables.debts.find((d) => d.id === DEBT_ID)?.settled_at).toBeNull();

    expect((await setDebtSettled(DEBT_FOREIGN, true))?.message).toMatch(/tidak ditemukan/i);
    expect((await deleteDebt(DEBT_FOREIGN))?.message).toMatch(/tidak ditemukan/i);
    expect(fake.tables.debts.find((d) => d.id === DEBT_FOREIGN)).toBeDefined();

    expect((await deleteDebt(DEBT_ID))?.ok).toBe(true);
    expect(fake.tables.debts.find((d) => d.id === DEBT_ID)).toBeUndefined();
  });

  it("requires a session", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await createDebt(undefined, validDebt()))?.message).toMatch(/sesi habis/i);
    expect((await setDebtSettled(DEBT_ID, true))?.message).toMatch(/sesi habis/i);
    expect((await settleDebt(DEBT_ID, { walletId: WALLET_SOURCE, categoryId: EXPENSE_CAT }))?.message).toMatch(/sesi habis/i);
  });

  it("settleDebt marks a debt paid and records an expense from the chosen wallet", async () => {
    const fake = setup();
    const res = await settleDebt(DEBT_ID, { walletId: WALLET_SOURCE, categoryId: EXPENSE_CAT });
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/pengeluaran dicatat dari Tunai/);
    expect(fake.tables.debts.find((d) => d.id === DEBT_ID)?.settled_at).toEqual(expect.any(String));
    expect(fake.tables.transactions).toHaveLength(1);
    expect(fake.tables.transactions[0]).toMatchObject({
      user_id: USER_ID,
      type: "expense",
      wallet_id: WALLET_SOURCE,
      category_id: EXPENSE_CAT,
      amount: 100_000,
      description: "Pelunasan utang: Budi",
    });
  });

  it("settleDebt records income for a receivable and can settle without a transaction", async () => {
    const tables = baseTables();
    tables.debts.push({
      id: RECEIVABLE_ID,
      user_id: USER_ID,
      kind: "receivable",
      counterparty: "Ani",
      amount: 250_000,
      due_date: null,
      settled_at: null,
      note: null,
      created_at: "2026-12-02T00:00:00.000Z",
    });
    const fake = setup(tables);
    const res = await settleDebt(RECEIVABLE_ID, { walletId: WALLET_ID, categoryId: INCOME_CAT });
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/pemasukan dicatat ke BCA/);
    expect(fake.tables.transactions.at(-1)).toMatchObject({
      type: "income",
      wallet_id: WALLET_ID,
      category_id: INCOME_CAT,
      amount: 250_000,
      description: "Terima piutang: Ani",
    });

    const plain = await settleDebt(DEBT_ID);
    expect(plain?.ok).toBe(true);
    expect(fake.tables.debts.find((d) => d.id === DEBT_ID)?.settled_at).toEqual(expect.any(String));
    expect(fake.tables.transactions).toHaveLength(1);
  });

  it("settleDebt rejects partial options, mismatched categories, and foreign references", async () => {
    const fake = setup();
    expect((await settleDebt(DEBT_ID, { walletId: WALLET_SOURCE }))?.message).toMatch(/tanpa catat transaksi/i);
    expect((await settleDebt(DEBT_ID, { categoryId: EXPENSE_CAT }))?.message).toMatch(/tanpa catat transaksi/i);
    expect((await settleDebt(DEBT_ID, { walletId: WALLET_SOURCE, categoryId: INCOME_CAT }))?.message).toMatch(
      /kategori pengeluaran/i,
    );
    expect((await settleDebt(DEBT_ID, { walletId: WALLET_FOREIGN, categoryId: EXPENSE_CAT }))?.message).toMatch(
      /dompet tidak ditemukan/i,
    );
    expect((await settleDebt(DEBT_ID, { walletId: WALLET_SOURCE, categoryId: FOREIGN_CAT }))?.message).toMatch(
      /kategori tidak ditemukan/i,
    );
    expect(fake.tables.debts.find((d) => d.id === DEBT_ID)?.settled_at).toBeNull();
    expect(fake.tables.transactions).toHaveLength(0);
  });

  it("settleDebt is idempotent for already-settled debts and ignores foreign rows", async () => {
    const fake = setup();
    expect((await settleDebt(DEBT_ID, { walletId: WALLET_SOURCE, categoryId: EXPENSE_CAT }))?.ok).toBe(true);
    const again = await settleDebt(DEBT_ID, { walletId: WALLET_SOURCE, categoryId: EXPENSE_CAT });
    expect(again?.message).toMatch(/sudah lunas/i);
    expect(fake.tables.transactions).toHaveLength(1);
    expect((await settleDebt(DEBT_FOREIGN))?.message).toMatch(/tidak ditemukan/i);
    expect(fake.tables.debts.find((d) => d.id === DEBT_FOREIGN)?.settled_at).toBeNull();
  });
});

describe("goals & debts loaders", () => {
  it("returns only the caller's goals and wallets", async () => {
    const fake = setup();
    const data = await getGoalsPageData(fake.supabase as never, USER_ID);
    expect(data.goals.map((g) => g.id)).toEqual([GOAL_ID]);
    expect(data.wallets.map((w) => w.id)).toEqual([WALLET_ID, WALLET_SOURCE]);
    expect(data.goals[0].saved_amount).toBe(1_000_000);
  });

  it("stores monthly auto-save settings and defaults them when omitted", async () => {
    const fake = setup();
    const configured = await createGoal(
      undefined,
      validGoal({
        auto_save_amount: "500000",
        auto_save_day: "15",
        auto_save_wallet_id: WALLET_SOURCE,
      }),
    );
    expect(configured?.ok).toBe(true);
    expect(fake.tables.goals.at(-1)).toMatchObject({
      auto_save_amount: 500_000,
      auto_save_day: 15,
      auto_save_wallet_id: WALLET_SOURCE,
    });

    const plain = await createGoal(undefined, validGoal({ name: "Tanpa auto" }));
    expect(plain?.ok).toBe(true);
    expect(fake.tables.goals.at(-1)).toMatchObject({
      auto_save_amount: 0,
      auto_save_day: 1,
      auto_save_wallet_id: null,
    });
  });

  it("validates auto-save amount, day, destination wallet, and source wallet", async () => {
    const tables = baseTables();
    tables.wallets.push({ id: WALLET_ARCHIVED, user_id: USER_ID, name: "Arsip", archived: true });
    const fake = setup(tables);

    const bad = await createGoal(
      undefined,
      validGoal({
        auto_save_amount: "500",
        auto_save_day: "31",
        auto_save_wallet_id: WALLET_ID,
      }),
    );
    expect(bad?.fields?.auto_save_amount).toEqual(expect.any(String));
    expect(bad?.fields?.auto_save_day).toEqual(expect.any(String));
    expect(bad?.fields?.auto_save_wallet_id).toMatch(/berbeda/i);

    const noGoalWallet = await createGoal(
      undefined,
      validGoal({ wallet_id: "", auto_save_amount: "500000", auto_save_wallet_id: WALLET_SOURCE }),
    );
    expect(noGoalWallet?.fields?.auto_save_wallet_id).toMatch(/tautkan tujuan/i);

    const archivedSource = await createGoal(
      undefined,
      validGoal({
        auto_save_amount: "500000",
        auto_save_wallet_id: WALLET_ARCHIVED,
      }),
    );
    expect(archivedSource?.fields?.auto_save_wallet_id).toMatch(/diarsipkan/i);

    const foreignSource = await createGoal(
      undefined,
      validGoal({
        auto_save_amount: "500000",
        auto_save_wallet_id: WALLET_FOREIGN,
      }),
    );
    expect(foreignSource?.fields?.auto_save_wallet_id).toMatch(/tidak ditemukan/i);
    expect(fake.tables.goals.filter((g) => g.user_id === USER_ID && g.name === "Laptop baru")).toHaveLength(0);
  });

  it("updates auto-save settings on an owned goal", async () => {
    const fake = setup();
    const res = await updateGoal(
      undefined,
      validGoal({
        id: GOAL_ID,
        auto_save_amount: "750000",
        auto_save_day: "10",
        auto_save_wallet_id: WALLET_SOURCE,
      }),
    );
    expect(res?.ok).toBe(true);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)).toMatchObject({
      auto_save_amount: 750_000,
      auto_save_day: 10,
      auto_save_wallet_id: WALLET_SOURCE,
    });
  });

  it("runs due goal auto-saves for the current user", async () => {
    const tables = baseTables();
    tables.goals[0] = {
      ...tables.goals[0],
      saved_amount: 1_000_000,
      auto_save_amount: 500_000,
      auto_save_day: 1,
      auto_save_wallet_id: WALLET_SOURCE,
    };
    const fake = setup(tables);
    const res = await runGoalAutoSaveNow();
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/1 setoran otomatis dicatat/i);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)?.saved_amount).toBe(1_500_000);
    expect(fake.tables.goals.find((g) => g.id === GOAL_ID)?.auto_save_last_month).toEqual(
      expect.stringMatching(/^\d{4}-\d{2}-01$/),
    );
    expect(fake.tables.transactions).toHaveLength(1);

    const again = await runGoalAutoSaveNow();
    expect(again?.ok).toBe(true);
    expect(again?.message).toMatch(/tidak ada setoran otomatis/i);
    expect(fake.tables.transactions).toHaveLength(1);
  });

  it("reports session expiry for goal auto-save", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await runGoalAutoSaveNow())?.message).toMatch(/sesi habis/i);
  });

  it("falls back to saved_amount 0 when migration 0009 is not applied yet", async () => {
    const fake = setup();
    const originalFrom = (fake.supabase as { from: (table: string) => unknown }).from;
    (fake.supabase as { from: (table: string) => unknown }).from = (table: string) => {
      const builder = originalFrom(table) as Record<string, unknown>;
      if (table !== "goals") return builder;
      const select = builder.select as (cols?: string) => unknown;
      builder.select = (cols?: string) => {
        const next = select(cols) as Record<string, unknown>;
        if (cols?.includes("saved_amount")) {
          // Simulate Postgres rejecting the unknown column.
          const failing = {
            eq: () => failing,
            order: () => failing,
            then: (resolve: (v: unknown) => unknown) =>
              Promise.resolve({
                data: null,
                error: { code: "42703", message: 'column "saved_amount" does not exist' },
              }).then(resolve),
          };
          return failing;
        }
        return next;
      };
      return builder;
    };
    const data = await getGoalsPageData(fake.supabase as never, USER_ID);
    expect(data.goals).toHaveLength(1);
    expect(data.goals[0].saved_amount).toBe(0);
  });

  it("falls back to default auto-save settings when migration 0016 is not applied yet", async () => {
    const fake = setup();
    const originalFrom = (fake.supabase as { from: (table: string) => unknown }).from;
    (fake.supabase as { from: (table: string) => unknown }).from = (table: string) => {
      const builder = originalFrom(table) as Record<string, unknown>;
      if (table !== "goals") return builder;
      const select = builder.select as (cols?: string) => unknown;
      builder.select = (cols?: string) => {
        if (cols?.includes("auto_save_amount")) {
          // Simulate Postgres rejecting the unknown auto-save columns.
          const failing = {
            eq: () => failing,
            order: () => failing,
            then: (resolve: (v: unknown) => unknown) =>
              Promise.resolve({
                data: null,
                error: { code: "42703", message: 'column "auto_save_amount" does not exist' },
              }).then(resolve),
          };
          return failing;
        }
        return select(cols);
      };
      return builder;
    };
    const data = await getGoalsPageData(fake.supabase as never, USER_ID);
    expect(data.autoSaveAvailable).toBe(false);
    expect(data.goals).toHaveLength(1);
    expect(data.goals[0]).toMatchObject({
      auto_save_amount: 0,
      auto_save_day: 1,
      auto_save_wallet_id: null,
      auto_save_last_month: null,
    });
  });

  it("sorts the caller's debts: open first (newest first), then settled", async () => {
    const tables = baseTables();
    tables.debts.push({
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      user_id: USER_ID,
      kind: "receivable",
      counterparty: "Lunas",
      amount: 50_000,
      due_date: null,
      settled_at: "2026-12-20T00:00:00.000Z",
      note: null,
      created_at: "2026-12-21T00:00:00.000Z",
    });
    const fake = setup(tables);
    const debts = await getDebts(fake.supabase as never, USER_ID);
    expect(debts.map((d) => d.id)).toEqual([DEBT_ID, "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"]);
  });

  it("returns debts with the caller's wallets and categories for the settlement form", async () => {
    const fake = setup();
    const data = await getDebtsPageData(fake.supabase as never, USER_ID);
    expect(data.debts.map((d) => d.id)).toEqual([DEBT_ID]);
    expect(data.wallets.map((w) => w.id)).toEqual([WALLET_ID, WALLET_SOURCE]);
    expect(data.categories.map((c) => c.id)).toEqual([EXPENSE_CAT, INCOME_CAT]);
  });
});
