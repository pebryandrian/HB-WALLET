import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "99999999-9999-4999-8999-999999999999";
const WALLET_BCA = "22222222-2222-4222-8222-222222222222";
const WALLET_ARCHIVED = "33333333-3333-4333-8333-333333333333";
const WALLET_FOREIGN = "44444444-4444-4444-8444-444444444444";
const CAT_EXPENSE = "55555555-5555-4555-8555-555555555555";
const CAT_ADJUST_EXPENSE = "66666666-6666-4666-8666-666666666666";
const CAT_ADJUST_INCOME = "77777777-7777-4777-8777-777777777777";

const state = vi.hoisted(() => ({
  current: null as null | { userId: string | null; supabase: unknown },
}));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return {
      supabase: state.current.supabase,
      user: state.current.userId ? { id: state.current.userId } : null,
    };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/notifications/generate", () => ({
  generateNotifications: vi.fn(async () => ({ created: 0 })),
}));

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import { toISODate, todayOf } from "@/lib/finance/period";
import { adjustWalletBalance } from "@/lib/wallets/actions";

function baseTables(): Record<string, Row[]> {
  return {
    wallets: [
      {
        id: WALLET_BCA,
        user_id: USER_ID,
        name: "BCA",
        type: "bank",
        initial_balance: 100_000,
        archived: false,
      },
      {
        id: WALLET_ARCHIVED,
        user_id: USER_ID,
        name: "Lama",
        type: "cash",
        initial_balance: 0,
        archived: true,
      },
      {
        id: WALLET_FOREIGN,
        user_id: OTHER_ID,
        name: "Orang lain",
        type: "bank",
        initial_balance: 0,
        archived: false,
      },
    ],
    categories: [
      {
        id: CAT_EXPENSE,
        user_id: USER_ID,
        name: "Makan & Minum",
        type: "expense",
        icon: "utensils",
        archived: false,
        sort_order: 0,
      },
    ],
    transactions: [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        user_id: USER_ID,
        wallet_id: WALLET_BCA,
        to_wallet_id: null,
        category_id: CAT_EXPENSE,
        type: "expense",
        amount: 40_000,
        description: "Makan siang",
        note: null,
        date: "2027-01-03",
        deleted_at: null,
      },
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        user_id: USER_ID,
        wallet_id: WALLET_BCA,
        to_wallet_id: null,
        category_id: CAT_EXPENSE,
        type: "expense",
        amount: 999_000,
        description: "Terhapus",
        note: null,
        date: "2027-01-04",
        deleted_at: "2027-01-04T10:00:00.000Z",
      },
    ],
  };
}

function setup(
  tables: Record<string, Row[]> = baseTables(),
  options: Parameters<typeof createFakeSupabase>[1] = {},
  userId: string | null = USER_ID,
) {
  const fake = createFakeSupabase(tables, options);
  state.current = { userId, supabase: fake.supabase };
  return fake;
}

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) fd.set(key, value);
  return fd;
}

function adjust(walletId: string, actual: string | number) {
  return form({ wallet_id: walletId, actual_balance: String(actual) });
}

beforeEach(() => {
  state.current = null;
});

describe("adjustWalletBalance", () => {
  it("records an income adjustment when the real balance is higher", async () => {
    const fake = setup();
    // Tercatat: 100.000 - 40.000 = 60.000 (transaksi soft-delete diabaikan).
    const res = await adjustWalletBalance(undefined, adjust(WALLET_BCA, 75_000));
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/Saldo BCA disesuaikan \+Rp/);
    expect(res?.message).toMatch(/pemasukan/i);

    const adjustCategory = fake.tables.categories.find(
      (c) => c.name === "Penyesuaian saldo" && c.type === "income",
    );
    expect(adjustCategory).toBeTruthy();
    expect(adjustCategory).toMatchObject({ user_id: USER_ID, icon: "tag", archived: false });

    const inserted = fake.tables.transactions.at(-1)!;
    expect(inserted).toMatchObject({
      user_id: USER_ID,
      wallet_id: WALLET_BCA,
      to_wallet_id: null,
      category_id: adjustCategory!.id,
      type: "income",
      amount: 15_000,
      description: "Penyesuaian saldo",
      date: toISODate(todayOf()),
    });
  });

  it("records an expense adjustment when the real balance is lower", async () => {
    const fake = setup();
    const res = await adjustWalletBalance(undefined, adjust(WALLET_BCA, 50_000));
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/−Rp/);
    expect(res?.message).toMatch(/pengeluaran/i);

    const adjustCategory = fake.tables.categories.find(
      (c) => c.name === "Penyesuaian saldo" && c.type === "expense",
    );
    expect(adjustCategory).toBeTruthy();
    expect(fake.tables.transactions.at(-1)).toMatchObject({
      wallet_id: WALLET_BCA,
      category_id: adjustCategory!.id,
      type: "expense",
      amount: 10_000,
      description: "Penyesuaian saldo",
    });
  });

  it("reuses an existing adjustment category and reactivates it when archived", async () => {
    const tables = baseTables();
    tables.categories.push({
      id: CAT_ADJUST_EXPENSE,
      user_id: USER_ID,
      name: "Penyesuaian saldo",
      type: "expense",
      icon: "tag",
      archived: true,
      sort_order: 1,
    });
    tables.categories.push({
      id: CAT_ADJUST_INCOME,
      user_id: USER_ID,
      name: "Penyesuaian saldo",
      type: "income",
      icon: "tag",
      archived: false,
      sort_order: 2,
    });
    const fake = setup(tables);
    const categoryCount = fake.tables.categories.length;

    const down = await adjustWalletBalance(undefined, adjust(WALLET_BCA, 55_000));
    expect(down?.ok).toBe(true);
    expect(fake.tables.categories).toHaveLength(categoryCount);
    expect(fake.tables.categories.find((c) => c.id === CAT_ADJUST_EXPENSE)?.archived).toBe(false);
    expect(fake.tables.transactions.at(-1)?.category_id).toBe(CAT_ADJUST_EXPENSE);

    // Kembalikan saldo ke 60.000 lalu naikkan ke 65.000 -> pakai kategori income yang ada.
    const up = await adjustWalletBalance(undefined, adjust(WALLET_BCA, 65_000));
    expect(up?.ok).toBe(true);
    expect(fake.tables.categories).toHaveLength(categoryCount);
    expect(fake.tables.transactions.at(-1)?.category_id).toBe(CAT_ADJUST_INCOME);
  });

  it("does nothing when the recorded balance already matches", async () => {
    const fake = setup();
    const beforeTx = fake.tables.transactions.length;
    const beforeCat = fake.tables.categories.length;
    const res = await adjustWalletBalance(undefined, adjust(WALLET_BCA, 60_000));
    expect(res?.ok).toBe(false);
    expect(res?.message).toMatch(/sudah sama/i);
    expect(fake.tables.transactions).toHaveLength(beforeTx);
    expect(fake.tables.categories).toHaveLength(beforeCat);
  });

  it("validates input, ownership, archived wallets, and session", async () => {
    const fake = setup();
    const before = fake.tables.transactions.length;

    const badWallet = await adjustWalletBalance(undefined, adjust("bukan-uuid", 10_000));
    expect(badWallet?.ok).toBeUndefined();
    expect(badWallet?.fields?.wallet_id).toBeTruthy();

    for (const invalid of ["abc", "1000.5", ""]) {
      const badAmount = await adjustWalletBalance(undefined, adjust(WALLET_BCA, invalid));
      expect(badAmount?.ok).toBeUndefined();
      expect(badAmount?.fields?.actual_balance).toBeTruthy();
    }

    const foreign = await adjustWalletBalance(undefined, adjust(WALLET_FOREIGN, 10_000));
    expect(foreign?.ok).toBeUndefined();
    expect(foreign?.message).toBe("Dompet tidak ditemukan.");

    const archived = await adjustWalletBalance(undefined, adjust(WALLET_ARCHIVED, 10_000));
    expect(archived?.ok).toBeUndefined();
    expect(archived?.message).toMatch(/diarsipkan/i);

    state.current = { userId: null, supabase: fake.supabase };
    const noSession = await adjustWalletBalance(undefined, adjust(WALLET_BCA, 10_000));
    expect(noSession?.ok).toBeUndefined();
    expect(noSession?.message).toMatch(/sesi habis/i);

    expect(fake.tables.transactions).toHaveLength(before);
  });

  it("falls back to note when migration 0006 is not applied", async () => {
    const fake = setup(baseTables(), { missingDescriptionColumn: true });
    const res = await adjustWalletBalance(undefined, adjust(WALLET_BCA, 70_000));
    expect(res?.ok).toBe(true);
    const inserted = fake.tables.transactions.at(-1)!;
    expect(inserted).not.toHaveProperty("description");
    expect(inserted).toMatchObject({ type: "income", amount: 10_000, note: "Penyesuaian saldo" });
  });

  it("returns a safe error when inserting the adjustment fails", async () => {
    const fake = setup(baseTables(), {
      errors: [{ table: "transactions", op: "insert", code: "XX000", message: "boom" }],
    });
    const before = fake.tables.transactions.length;
    const res = await adjustWalletBalance(undefined, adjust(WALLET_BCA, 70_000));
    expect(res?.ok).toBeUndefined();
    expect(res?.message).toMatch(/gagal menyimpan penyesuaian saldo/i);
    expect(fake.tables.transactions).toHaveLength(before);
  });
});
