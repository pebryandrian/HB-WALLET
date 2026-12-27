import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER = "99999999-9999-4999-8999-999999999999";
const WALLET_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_WALLET = "33333333-3333-4333-8333-333333333333";
const WALLET_ARCHIVED = "44444444-4444-4444-8444-444444444444";
const CAT_EXPENSE = "55555555-5555-4555-8555-555555555555";
const CAT_INCOME = "66666666-6666-4666-8666-666666666666";
const CAT_ARCHIVED = "77777777-7777-4777-8777-777777777777";
const CAT_OTHER_USER = "88888888-8888-4888-8888-888888888888";

const state = vi.hoisted(() => ({ current: null as null | { userId: string | null; supabase: unknown } }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import { createTransaction, deleteTransaction, restoreTransaction, updateTransaction } from "@/lib/transactions/actions";

function baseTables(): Record<string, Row[]> {
  return {
    wallets: [
      { id: WALLET_ID, user_id: USER_ID, name: "BCA", archived: false },
      { id: WALLET_ARCHIVED, user_id: USER_ID, name: "Lama", archived: true },
      { id: OTHER_WALLET, user_id: OTHER_USER, name: "Orang lain", archived: false },
    ],
    categories: [
      { id: CAT_EXPENSE, user_id: USER_ID, name: "Makan", type: "expense", archived: false },
      { id: CAT_INCOME, user_id: USER_ID, name: "Gaji", type: "income", archived: false },
      { id: CAT_ARCHIVED, user_id: USER_ID, name: "Arsip", type: "expense", archived: true },
      { id: CAT_OTHER_USER, user_id: OTHER_USER, name: "Rahasia", type: "expense", archived: false },
    ],
    transactions: [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        user_id: USER_ID,
        wallet_id: WALLET_ID,
        to_wallet_id: null,
        category_id: CAT_EXPENSE,
        type: "expense",
        amount: 25_000,
        description: "Makan siang",
        note: null,
        date: "2026-05-12",
        client_id: null,
        deleted_at: null,
      },
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        user_id: OTHER_USER,
        wallet_id: OTHER_WALLET,
        to_wallet_id: null,
        category_id: CAT_OTHER_USER,
        type: "expense",
        amount: 99_000,
        description: "Milik orang lain",
        note: null,
        date: "2026-05-12",
        client_id: null,
        deleted_at: null,
      },
    ],
  };
}

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

function validExpense(overrides: Record<string, string> = {}) {
  return form({
    type: "expense",
    wallet_id: WALLET_ID,
    category_id: CAT_EXPENSE,
    amount: "35000",
    description: " Makan malam ",
    note: "",
    date: "2026-05-13",
    ...overrides,
  });
}

function setup(tables = baseTables(), errors: Parameters<typeof createFakeSupabase>[1] = {}) {
  const fake = createFakeSupabase(tables, errors);
  state.current = { userId: USER_ID, supabase: fake.supabase };
  return fake;
}

beforeEach(() => {
  state.current = null;
});

describe("createTransaction", () => {
  it("creates an expense and trims the description", async () => {
    const fake = setup();
    const res = await createTransaction(undefined, validExpense());
    expect(res?.ok).toBe(true);
    const created = fake.tables.transactions.at(-1)!;
    expect(created).toMatchObject({
      user_id: USER_ID,
      wallet_id: WALLET_ID,
      category_id: CAT_EXPENSE,
      type: "expense",
      amount: 35_000,
      description: "Makan malam",
      note: null,
      date: "2026-05-13",
    });
  });

  it("creates an income with an income category", async () => {
    const fake = setup();
    const res = await createTransaction(undefined, validExpense({ type: "income", category_id: CAT_INCOME, description: "Gaji" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.transactions.at(-1)).toMatchObject({ type: "income", category_id: CAT_INCOME });
  });

  it("returns field errors on invalid input without touching the database", async () => {
    const fake = setup();
    const before = fake.tables.transactions.length;
    const res = await createTransaction(undefined, validExpense({ amount: "0", description: "", date: "2026-02-31" }));
    expect(res?.ok).toBeUndefined();
    expect(res?.fields).toMatchObject({
      amount: expect.any(String),
      description: expect.any(String),
      date: expect.any(String),
    });
    expect(fake.tables.transactions).toHaveLength(before);
  });

  it("returns a session message when unauthenticated", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    const res = await createTransaction(undefined, validExpense());
    expect(res?.ok).toBeUndefined();
    expect(res?.message).toMatch(/sesi habis/i);
  });

  it("forbids another user's wallet", async () => {
    setup();
    const res = await createTransaction(undefined, validExpense({ wallet_id: OTHER_WALLET }));
    expect(res?.fields?.wallet_id).toBe("Dompet tidak ditemukan");
  });

  it("forbids another user's category", async () => {
    setup();
    const res = await createTransaction(undefined, validExpense({ category_id: CAT_OTHER_USER }));
    expect(res?.fields?.category_id).toBe("Kategori tidak ditemukan");
  });

  it("forbids an archived wallet and archived category", async () => {
    setup();
    const archivedWallet = await createTransaction(undefined, validExpense({ wallet_id: WALLET_ARCHIVED }));
    expect(archivedWallet?.fields?.wallet_id).toMatch(/diarsipkan/i);
    const archivedCategory = await createTransaction(undefined, validExpense({ category_id: CAT_ARCHIVED }));
    expect(archivedCategory?.fields?.category_id).toMatch(/diarsipkan/i);
  });

  it("rejects a category whose type does not match the transaction type", async () => {
    setup();
    const res = await createTransaction(undefined, validExpense({ type: "income", category_id: CAT_EXPENSE }));
    expect(res?.fields?.category_id).toBe("Pilih kategori pemasukan");
  });

  it("returns the existing transaction when the same client_id is sent twice", async () => {
    const fake = setup();
    const clientId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const first = await createTransaction(undefined, validExpense({ client_id: clientId }));
    expect(first?.ok).toBe(true);
    const countAfterFirst = fake.tables.transactions.length;

    const second = await createTransaction(undefined, validExpense({ client_id: clientId }));
    expect(second?.ok).toBe(true);
    expect(second?.id).toBe(first?.id);
    expect(fake.tables.transactions).toHaveLength(countAfterFirst);
  });

  it("maps unique violations on other constraints to a conflict message", async () => {
    setup(baseTables(), { errors: [{ table: "transactions", op: "insert", code: "23505" }] });
    const res = await createTransaction(undefined, validExpense());
    expect(res?.ok).toBeUndefined();
    expect(res?.message).toMatch(/sudah tercatat/i);
  });

  it("hides raw database text on unexpected errors", async () => {
    setup(baseTables(), { errors: [{ table: "transactions", op: "insert", code: "XX000", message: "relation does not exist" }] });
    const res = await createTransaction(undefined, validExpense());
    expect(res?.message).toBe("Gagal menyimpan transaksi. Coba lagi sebentar lagi.");
    expect(res?.message).not.toContain("relation");
  });

  it("falls back to the legacy note column when description does not exist yet", async () => {
    const fake = setup(baseTables(), { missingDescriptionColumn: true });
    const res = await createTransaction(undefined, validExpense({ description: "Makan malam", note: "bareng teman" }));
    expect(res?.ok).toBe(true);
    const created = fake.tables.transactions.at(-1)!;
    expect(created.note).toBe("bareng teman");
    expect(created.description).toBeUndefined();
  });

  it("legacy fallback uses description as note when no extra note is given", async () => {
    const fake = setup(baseTables(), { missingDescriptionColumn: true });
    const res = await createTransaction(undefined, validExpense({ description: "Hanya deskripsi" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.transactions.at(-1)!.note).toBe("Hanya deskripsi");
  });
});

describe("updateTransaction", () => {
  const TX_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

  it("updates an owned transaction", async () => {
    const fake = setup();
    const res = await updateTransaction(undefined, validExpense({ id: TX_ID, amount: "40000", description: "Diubah" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.transactions.find((t) => t.id === TX_ID)).toMatchObject({ amount: 40_000, description: "Diubah" });
  });

  it("updates through the legacy note column when description does not exist yet", async () => {
    const fake = setup(baseTables(), { missingDescriptionColumn: true });
    const res = await updateTransaction(undefined, validExpense({ id: TX_ID, description: "Diubah lama" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.transactions.find((t) => t.id === TX_ID)).toMatchObject({ note: "Diubah lama" });
  });

  it("returns not found for a malformed id", async () => {
    setup();
    const res = await updateTransaction(undefined, validExpense({ id: "not-a-uuid" }));
    expect(res?.message).toBe("Transaksi tidak ditemukan.");
  });

  it("does not update another user's transaction", async () => {
    const fake = setup();
    const res = await updateTransaction(undefined, validExpense({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", wallet_id: OTHER_WALLET, category_id: CAT_OTHER_USER }));
    // The owned, non-deleted lookup runs first, so a foreign row is reported as not found.
    expect(res?.message).toBe("Transaksi tidak ditemukan.");
    expect(fake.tables.transactions.find((t) => t.id === "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")?.description).toBe("Milik orang lain");
  });

  it("reports a foreign transaction as not found even with the caller's own wallet and category", async () => {
    const fake = setup();
    const res = await updateTransaction(
      undefined,
      validExpense({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", wallet_id: WALLET_ID, category_id: CAT_EXPENSE }),
    );
    expect(res?.message).toBe("Transaksi tidak ditemukan.");
    expect(fake.tables.transactions.find((t) => t.id === "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")?.description).toBe("Milik orang lain");
  });

  it("cannot update a soft-deleted transaction", async () => {
    const fake = setup();
    await deleteTransaction(TX_ID);
    const res = await updateTransaction(undefined, validExpense({ id: TX_ID, description: "Ubah setelah hapus" }));
    expect(res?.message).toBe("Transaksi tidak ditemukan.");
    expect(fake.tables.transactions.find((t) => t.id === TX_ID)?.description).toBe("Makan siang");
  });

  it("allows keeping an archived wallet/category that the transaction already references", async () => {
    const tables = baseTables();
    tables.wallets = [
      { ...tables.wallets[0], archived: true },
      tables.wallets[1],
      tables.wallets[2],
    ];
    tables.categories = [
      { ...tables.categories[0], archived: true },
      ...tables.categories.slice(1),
    ];
    setup(tables);
    const res = await updateTransaction(
      undefined,
      validExpense({ id: TX_ID, wallet_id: WALLET_ID, category_id: CAT_EXPENSE, description: "Deskripsi baru" }),
    );
    expect(res?.ok).toBe(true);
  });

  it("rejects switching to an archived wallet/category that the transaction did not reference", async () => {
    const tables = baseTables();
    tables.wallets = tables.wallets.map((w) => (w.id === WALLET_ID ? { ...w, archived: false } : w));
    setup(tables);
    const res = await updateTransaction(
      undefined,
      validExpense({ id: TX_ID, wallet_id: WALLET_ARCHIVED }),
    );
    expect(res?.fields?.wallet_id).toBe("Dompet sudah diarsipkan. Pilih dompet lain.");
  });

  it("returns not found for an unknown owned-looking id", async () => {
    setup();
    const res = await updateTransaction(undefined, validExpense({ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }));
    expect(res?.message).toBe("Transaksi tidak ditemukan.");
  });

  it("requires auth", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    const res = await updateTransaction(undefined, validExpense({ id: TX_ID }));
    expect(res?.message).toMatch(/sesi habis/i);
  });
});

describe("deleteTransaction / restoreTransaction", () => {
  const TX_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

  it("soft deletes an owned transaction", async () => {
    const fake = setup();
    const res = await deleteTransaction(TX_ID);
    expect(res?.ok).toBe(true);
    const row = fake.tables.transactions.find((t) => t.id === TX_ID)!;
    expect(row.deleted_at).toEqual(expect.any(String));
  });

  it("returns not found for malformed ids without querying", async () => {
    setup();
    expect((await deleteTransaction("bukan-uuid"))?.message).toBe("Transaksi tidak ditemukan.");
    expect((await restoreTransaction("bukan-uuid"))?.message).toBe("Transaksi tidak ditemukan.");
  });

  it("cannot delete or restore another user's transaction", async () => {
    const fake = setup();
    const foreign = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    expect((await deleteTransaction(foreign))?.message).toBe("Transaksi tidak ditemukan.");
    expect(fake.tables.transactions.find((t) => t.id === foreign)?.deleted_at).toBeNull();
    expect((await restoreTransaction(foreign))?.message).toBe("Transaksi tidak ditemukan.");
  });

  it("treats deleting an already-deleted transaction as not found", async () => {
    setup();
    await deleteTransaction(TX_ID);
    expect((await deleteTransaction(TX_ID))?.message).toBe("Transaksi tidak ditemukan.");
  });

  it("restores a soft-deleted transaction", async () => {
    const fake = setup();
    await deleteTransaction(TX_ID);
    const res = await restoreTransaction(TX_ID);
    expect(res?.ok).toBe(true);
    expect(fake.tables.transactions.find((t) => t.id === TX_ID)?.deleted_at).toBeNull();
  });

  it("requires auth", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await deleteTransaction(TX_ID))?.message).toMatch(/sesi habis/i);
    expect((await restoreTransaction(TX_ID))?.message).toMatch(/sesi habis/i);
  });
});
