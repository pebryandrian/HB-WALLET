import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "99999999-9999-4999-8999-999999999999";
const WALLET_BCA = "22222222-2222-4222-8222-222222222222";
const WALLET_CASH = "33333333-3333-4333-8333-333333333333";
const CAT_FOOD = "44444444-4444-4444-8444-444444444444";
const CAT_SALARY = "55555555-5555-4555-8555-555555555555";

const state = vi.hoisted(() => ({ current: null as null | { userId: string | null; supabase: unknown } }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import { importTransactionsCsv } from "@/lib/imports/actions";
import { getImportsPageData } from "@/lib/data/imports";

const HEADER = "Tanggal,Jenis,Deskripsi,Kategori,Dompet,Dompet Tujuan,Catatan,Nominal";

function baseTables(): Record<string, Row[]> {
  return {
    wallets: [
      { id: WALLET_BCA, user_id: USER_ID, name: "BCA", type: "bank", archived: false, initial_balance: 0 },
      { id: WALLET_CASH, user_id: USER_ID, name: "Tunai", type: "cash", archived: false, initial_balance: 0 },
      { id: "66666666-6666-4666-8666-666666666666", user_id: OTHER_ID, name: "BCA", type: "bank", archived: false },
    ],
    categories: [
      { id: CAT_FOOD, user_id: USER_ID, name: "Makan & Minum", type: "expense", icon: "utensils", archived: false, sort_order: 1 },
      { id: CAT_SALARY, user_id: USER_ID, name: "Gaji", type: "income", icon: "banknote", archived: false, sort_order: 2 },
      { id: "77777777-7777-4777-8777-777777777777", user_id: OTHER_ID, name: "Rahasia", type: "expense", icon: "tag", archived: false },
    ],
    transactions: [],
    imports: [],
  };
}

function setup(tables: Record<string, Row[]> = baseTables(), userId: string | null = USER_ID) {
  const fake = createFakeSupabase(tables);
  state.current = { userId, supabase: fake.supabase };
  return fake;
}

function form(csv: string, extra: Record<string, string> = {}): FormData {
  const fd = new FormData();
  fd.set("csv", csv);
  fd.set("map_date", "Tanggal");
  fd.set("map_amount", "Nominal");
  fd.set("map_wallet", "Dompet");
  fd.set("map_type", "Jenis");
  fd.set("map_description", "Deskripsi");
  fd.set("map_category", "Kategori");
  fd.set("map_toWallet", "Dompet Tujuan");
  fd.set("map_note", "Catatan");
  for (const [k, v] of Object.entries(extra)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  state.current = null;
});

describe("importTransactionsCsv", () => {
  it("imports valid rows, creates missing wallets/categories, and records history", async () => {
    const fake = setup();
    const csv = [
      HEADER,
      "2026-12-01,Pengeluaran,Makan siang,Makan & Minum,BCA,,Nasi padang,25000",
      "2026-12-02,Pemasukan,Gaji,Gaji,BCA,,,5000000",
      "2026-12-03,Pengeluaran,Kopi,Jajan,GoPay,,,18000",
    ].join("\n");

    const res = await importTransactionsCsv(undefined, form(csv));
    expect(res?.ok).toBe(true);
    expect(res?.imported).toBe(3);
    expect(res?.createdWallets).toBe(1);
    expect(res?.createdCategories).toBe(1);
    expect(res?.message).toMatch(/3 transaksi berhasil diimpor/i);

    const txns = fake.tables.transactions;
    expect(txns).toHaveLength(3);
    expect(txns[0]).toMatchObject({
      user_id: USER_ID,
      wallet_id: WALLET_BCA,
      category_id: CAT_FOOD,
      type: "expense",
      amount: 25_000,
      description: "Makan siang",
      note: "Nasi padang",
      date: "2026-12-01",
    });
    expect(txns[0].client_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(txns[1]).toMatchObject({ type: "income", category_id: CAT_SALARY, amount: 5_000_000 });
    expect(txns[2].wallet_id).not.toBe(WALLET_BCA);
    expect(txns[2].wallet_id).not.toBe(WALLET_CASH); // newly created GoPay

    // New wallet & category belong to the user.
    const goPay = fake.tables.wallets.find((w) => w.name === "GoPay");
    expect(goPay).toMatchObject({ user_id: USER_ID, type: "cash" });
    const jajan = fake.tables.categories.find((c) => c.name === "Jajan");
    expect(jajan).toMatchObject({ user_id: USER_ID, type: "expense" });

    // History recorded.
    expect(fake.tables.imports).toHaveLength(1);
    expect(fake.tables.imports[0]).toMatchObject({
      user_id: USER_ID,
      source: "csv",
      status: "imported",
      raw: { total_rows: 3, imported: 3, skipped_existing: 0, skipped_invalid: 0 },
    });
  });

  it("is idempotent: importing the same CSV again does not duplicate transactions", async () => {
    const fake = setup();
    const csv = [HEADER, "2026-12-01,Pengeluaran,Kopi,Makan & Minum,BCA,,,18000"].join("\n");

    const first = await importTransactionsCsv(undefined, form(csv));
    expect(first?.imported).toBe(1);
    const second = await importTransactionsCsv(undefined, form(csv));
    expect(second?.ok).toBe(true);
    expect(second?.imported).toBe(0);
    expect(second?.skippedExisting).toBe(1);
    expect(second?.message).toMatch(/1 sudah pernah diimpor/i);
    expect(fake.tables.transactions).toHaveLength(1);
    expect(fake.tables.imports).toHaveLength(2);
    expect(fake.tables.imports[1].raw).toMatchObject({ imported: 0, skipped_existing: 1 });
  });

  it("keeps two different identical-looking purchases when both lines exist in the CSV", async () => {
    const fake = setup();
    const csv = [
      HEADER,
      "2026-12-01,Pengeluaran,Kopi,Makan & Minum,BCA,,,18000",
      "2026-12-01,Pengeluaran,Kopi,Makan & Minum,BCA,,,18000",
    ].join("\n");
    const res = await importTransactionsCsv(undefined, form(csv));
    expect(res?.imported).toBe(1);
    expect(res?.skippedInvalid).toBe(1);
    expect(fake.tables.transactions).toHaveLength(1);
  });

  it("skips invalid rows and reports counts", async () => {
    const fake = setup();
    const csv = [
      HEADER,
      "2026-12-01,Pengeluaran,Valid,Makan & Minum,BCA,,,25000",
      "2026-02-31,Pengeluaran,Tanggal salah,Makan & Minum,BCA,,,25000",
      ",Pengeluaran,Tanpa tanggal,Makan & Minum,BCA,,,25000",
      "2026-12-03,Transfer,Tanpa tujuan,Transfer,BCA,,,10000",
    ].join("\n");
    const res = await importTransactionsCsv(undefined, form(csv));
    expect(res?.ok).toBe(true);
    expect(res?.imported).toBe(1);
    expect(res?.skippedInvalid).toBe(3);
    expect(fake.tables.transactions).toHaveLength(1);
  });

  it("supports transfer rows between wallets", async () => {
    const fake = setup();
    const csv = [HEADER, "2026-12-04,Transfer,Pindah dana,Transfer,BCA,Tunai,,100000"].join("\n");
    const res = await importTransactionsCsv(undefined, form(csv));
    expect(res?.ok).toBe(true);
    expect(fake.tables.transactions[0]).toMatchObject({
      type: "transfer",
      wallet_id: WALLET_BCA,
      to_wallet_id: WALLET_CASH,
      category_id: null,
      amount: 100_000,
    });
  });

  it("rejects empty input, too-large files, missing header/data, and missing required mapping", async () => {
    const fake = setup();
    expect((await importTransactionsCsv(undefined, form("")))?.message).toMatch(/masih kosong/i);
    expect((await importTransactionsCsv(undefined, form(HEADER)))?.message).toMatch(/minimal satu baris/i);

    const huge = `${HEADER}\n${"2026-12-01,Pengeluaran," + "x".repeat(1024 * 1024)}\n`.repeat(3);
    expect((await importTransactionsCsv(undefined, form(huge)))?.message).toMatch(/terlalu besar/i);

    const missingMapping = new FormData();
    missingMapping.set("csv", `${HEADER}\n2026-12-01,Pengeluaran,A,Makan & Minum,BCA,,,1000`);
    missingMapping.set("map_date", "Tanggal");
    expect((await importTransactionsCsv(undefined, missingMapping))?.message).toMatch(/wajib dipetakan/i);

    const badHeader = new FormData();
    badHeader.set("csv", `${HEADER}\n2026-12-01,Pengeluaran,A,Makan & Minum,BCA,,,1000`);
    badHeader.set("map_date", "Tanggal");
    badHeader.set("map_amount", "Nominal");
    badHeader.set("map_wallet", "Kolom Hilang");
    expect((await importTransactionsCsv(undefined, badHeader))?.message).toMatch(/tidak cocok/i);
    expect(fake.tables.transactions).toHaveLength(0);
  });

  it("never imports into another user's wallet/category (only own references are considered)", async () => {
    const fake = setup();
    const csv = [HEADER, "2026-12-01,Pengeluaran,Kopi,Rahasia,BCA,,,18000"].join("\n");
    const res = await importTransactionsCsv(undefined, form(csv));
    expect(res?.ok).toBe(true);
    // "Rahasia" is another user's category → created as a new category for this user instead of using theirs.
    const created = fake.tables.categories.find((c) => c.user_id === USER_ID && c.name === "Rahasia");
    expect(created).toBeDefined();
    expect(fake.tables.transactions[0].category_id).toBe(created?.id);
  });

  it("requires a session", async () => {
    setup(baseTables(), null);
    const res = await importTransactionsCsv(undefined, form(`${HEADER}\n2026-12-01,Pengeluaran,A,Makan & Minum,BCA,,,1000`));
    expect(res?.message).toMatch(/sesi habis/i);
  });

  it("records a failed history entry and reports when insert fails", async () => {
    const fake = createFakeSupabase(baseTables(), {
      errors: [{ table: "transactions", op: "insert", code: "42501", message: "permission denied" }],
    });
    state.current = { userId: USER_ID, supabase: fake.supabase };
    const res = await importTransactionsCsv(undefined, form(`${HEADER}\n2026-12-01,Pengeluaran,A,Makan & Minum,BCA,,,1000`));
    expect(res?.ok).toBe(false);
    expect(res?.imported).toBe(0);
    expect(res?.message).toMatch(/tidak punya akses/i);
    expect(fake.tables.transactions).toHaveLength(0);
    expect(fake.tables.imports.at(-1)).toMatchObject({
      status: "failed",
      raw: expect.objectContaining({ error: expect.any(String) }),
    });
  });
});

describe("getImportsPageData", () => {
  it("returns only the caller's wallets, categories, and newest import history", async () => {
    const tables = baseTables();
    tables.imports = [
      { id: "i1", user_id: USER_ID, source: "csv", status: "imported", raw: { imported: 2 }, created_at: "2026-12-02T00:00:00Z" },
      { id: "i2", user_id: OTHER_ID, source: "csv", status: "imported", raw: { imported: 9 }, created_at: "2026-12-03T00:00:00Z" },
    ];
    const fake = setup(tables);
    const data = await getImportsPageData(fake.supabase as never, USER_ID);
    expect(data.wallets.map((w) => w.name)).toEqual(["BCA", "Tunai"]);
    expect(data.categories.map((c) => c.name)).toEqual(["Makan & Minum", "Gaji"]);
    expect(data.history.map((h) => h.id)).toEqual(["i1"]);
  });
});
