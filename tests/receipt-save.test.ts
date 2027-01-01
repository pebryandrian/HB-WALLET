import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "99999999-9999-4999-8999-999999999999";
const WALLET_BCA = "22222222-2222-4222-8222-222222222222";
const WALLET_ARCHIVED = "33333333-3333-4333-8333-333333333333";
const WALLET_FOREIGN = "44444444-4444-4444-8444-444444444444";
const CAT_FOOD = "55555555-5555-4555-8555-555555555555";
const CAT_SALARY = "66666666-6666-4666-8666-666666666666";
const CAT_ARCHIVED = "77777777-7777-4777-8777-777777777777";

const state = vi.hoisted(() => ({ current: null as null | { userId: string | null; supabase: unknown } }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/notifications/generate", () => ({ generateNotifications: vi.fn(async () => ({ created: 0 })) }));

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import { saveReceiptTransaction } from "@/lib/imports/actions";

function baseTables(): Record<string, Row[]> {
  return {
    wallets: [
      { id: WALLET_BCA, user_id: USER_ID, name: "BCA", type: "bank", archived: false, initial_balance: 0 },
      { id: WALLET_ARCHIVED, user_id: USER_ID, name: "Lama", type: "cash", archived: true, initial_balance: 0 },
      { id: WALLET_FOREIGN, user_id: OTHER_ID, name: "Orang lain", type: "cash", archived: false, initial_balance: 0 },
    ],
    categories: [
      { id: CAT_FOOD, user_id: USER_ID, name: "Makan & Minum", type: "expense", icon: "utensils", archived: false },
      { id: CAT_SALARY, user_id: USER_ID, name: "Gaji", type: "income", icon: "banknote", archived: false },
      { id: CAT_ARCHIVED, user_id: USER_ID, name: "Arsip", type: "expense", icon: "tag", archived: true },
    ],
    transactions: [],
    imports: [],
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

function form(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const entries: Record<string, string> = {
    description: "Indomaret",
    amount: "45000",
    date: "2027-01-05",
    category_id: CAT_FOOD,
    wallet_id: WALLET_BCA,
    note: "Item: Kopi Rp18.000, Roti Rp27.000",
    items_count: "2",
    ...overrides,
  };
  for (const [key, value] of Object.entries(entries)) fd.set(key, value);
  return fd;
}

beforeEach(() => {
  state.current = null;
});

describe("saveReceiptTransaction", () => {
  it("saves an expense from a scanned receipt and records OCR import history", async () => {
    const fake = setup();
    const res = await saveReceiptTransaction(undefined, form());
    expect(res?.ok).toBe(true);
    expect(res?.imported).toBe(1);
    expect(res?.message).toMatch(/Indomaret.*disimpan/i);

    expect(fake.tables.transactions).toHaveLength(1);
    expect(fake.tables.transactions[0]).toMatchObject({
      user_id: USER_ID,
      wallet_id: WALLET_BCA,
      category_id: CAT_FOOD,
      type: "expense",
      amount: 45_000,
      description: "Indomaret",
      note: "Item: Kopi Rp18.000, Roti Rp27.000",
      date: "2027-01-05",
    });
    expect(fake.tables.transactions[0].client_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(fake.tables.imports).toHaveLength(1);
    expect(fake.tables.imports[0]).toMatchObject({
      user_id: USER_ID,
      source: "ocr",
      status: "imported",
      raw: {
        total_rows: 1,
        imported: 1,
        skipped_existing: 0,
        skipped_invalid: 0,
        merchant: "Indomaret",
        items_count: 2,
      },
    });
  });

  it("is idempotent for the same receipt fields (double click / retry)", async () => {
    const fake = setup();
    expect((await saveReceiptTransaction(undefined, form()))?.ok).toBe(true);
    const again = await saveReceiptTransaction(undefined, form());
    expect(again?.ok).toBe(true);
    expect(again?.imported).toBe(0);
    expect(again?.skippedExisting).toBe(1);
    expect(again?.message).toMatch(/sudah tercatat/i);
    expect(fake.tables.transactions).toHaveLength(1);
    expect(fake.tables.imports).toHaveLength(2);
    expect(fake.tables.imports[1].raw).toMatchObject({ skipped_existing: 1, imported: 0 });
  });

  it("validates required fields and ownership of wallet/category", async () => {
    const fake = setup();
    expect((await saveReceiptTransaction(undefined, form({ description: "" })))?.ok).toBe(false);
    expect((await saveReceiptTransaction(undefined, form({ amount: "0" })))?.ok).toBe(false);
    expect((await saveReceiptTransaction(undefined, form({ category_id: "" })))?.ok).toBe(false);

    expect((await saveReceiptTransaction(undefined, form({ wallet_id: WALLET_ARCHIVED })))?.message).toMatch(/diarsipkan/i);
    expect((await saveReceiptTransaction(undefined, form({ wallet_id: WALLET_FOREIGN })))?.message).toMatch(/dompet tidak ditemukan/i);
    expect((await saveReceiptTransaction(undefined, form({ category_id: CAT_SALARY })))?.message).toMatch(/kategori pengeluaran/i);
    expect((await saveReceiptTransaction(undefined, form({ category_id: CAT_ARCHIVED })))?.message).toMatch(/diarsipkan/i);
    expect((await saveReceiptTransaction(undefined, form({ category_id: WALLET_FOREIGN })))?.message).toMatch(/kategori tidak ditemukan/i);
    expect(fake.tables.transactions).toHaveLength(0);
    expect(fake.tables.imports).toHaveLength(0);
  });

  it("records failed OCR import history when inserting the transaction fails", async () => {
    const fake = setup(baseTables(), {
      errors: [{ table: "transactions", op: "insert", code: "XX000", message: "boom" }],
    });
    const res = await saveReceiptTransaction(undefined, form());
    expect(res?.ok).toBe(false);
    expect(res?.message).toMatch(/gagal menyimpan/i);
    expect(fake.tables.transactions).toHaveLength(0);
    expect(fake.tables.imports[0]).toMatchObject({
      source: "ocr",
      status: "failed",
      raw: { error: "Gagal menyimpan transaksi struk", merchant: "Indomaret" },
    });
  });

  it("stores description in note when migration 0006 is not applied", async () => {
    const fake = setup(baseTables(), { missingDescriptionColumn: true });
    const res = await saveReceiptTransaction(undefined, form({ note: "" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.transactions[0]).not.toHaveProperty("description");
    expect(fake.tables.transactions[0].note).toBe("Indomaret");
  });

  it("requires a session", async () => {
    setup(baseTables(), {}, null);
    const res = await saveReceiptTransaction(undefined, form());
    expect(res?.ok).toBe(false);
    expect(res?.message).toMatch(/sesi habis/i);
  });

  it("saves the scanned receipt photo and links receipt_path", async () => {
    const fake = setup();
    const image = `data:image/jpeg;base64,${Buffer.from("receipt-photo-bytes").toString("base64")}`;
    const res = await saveReceiptTransaction(undefined, form({ receipt_data_url: image }));
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/foto struk ikut tersimpan/i);

    const inserted = fake.tables.transactions[0];
    expect(inserted.receipt_path).toBe(`${USER_ID}/${inserted.id}.jpg`);
    expect(fake.storage.get(`receipts/${USER_ID}/${inserted.id}.jpg`)?.contentType).toBe(
      "image/jpeg",
    );
    expect(fake.tables.imports[0].raw).toMatchObject({ receipt_saved: true });
  });

  it("rejects an invalid receipt photo and skips upload when migration 0017 is missing", async () => {
    const fake = setup();
    const invalid = await saveReceiptTransaction(undefined, form({ receipt_data_url: "rusak" }));
    expect(invalid?.ok).toBe(false);
    expect(invalid?.message).toMatch(/foto struk tidak valid/i);
    expect(fake.tables.transactions).toHaveLength(0);

    const legacy = setup(baseTables(), { missingReceiptPathColumn: true });
    const image = `data:image/jpeg;base64,${Buffer.from("receipt-photo-bytes").toString("base64")}`;
    const res = await saveReceiptTransaction(undefined, form({ receipt_data_url: image }));
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/foto struk gagal disimpan/i);
    expect(legacy.tables.transactions).toHaveLength(1);
    expect(legacy.storage.size).toBe(0);
  });
});
