import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "99999999-9999-4999-8999-999999999999";
const WALLET_ID = "22222222-2222-4222-8222-222222222222";
const CAT_ID = "55555555-5555-4555-8555-555555555555";
const TXN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TXN_NO_PHOTO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TXN_FOREIGN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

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
import { getTransactionById, getTransactionsPageData } from "@/lib/data/transactions";
import {
  createReceiptSignedUrl,
  isOwnedReceiptPath,
  parseReceiptDataUrl,
  receiptObjectPath,
  RECEIPT_BUCKET,
  removeReceiptObject,
  uploadReceiptPhoto,
} from "@/lib/imports/receipt-storage";
import { createTransaction, deleteTransactionReceipt } from "@/lib/transactions/actions";

type ActionClient = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

const IMAGE = `data:image/jpeg;base64,${Buffer.from("fake-jpeg-receipt-bytes").toString("base64")}`;
const PNG_IMAGE = `data:image/png;base64,${Buffer.from("fake-png-receipt-bytes").toString("base64")}`;

function baseTables(): Record<string, Row[]> {
  return {
    wallets: [
      {
        id: WALLET_ID,
        user_id: USER_ID,
        name: "BCA",
        type: "bank",
        initial_balance: 100_000,
        archived: false,
      },
    ],
    categories: [
      {
        id: CAT_ID,
        user_id: USER_ID,
        name: "Makan & Minum",
        type: "expense",
        icon: "utensils",
        archived: false,
      },
    ],
    transactions: [
      {
        id: TXN_ID,
        user_id: USER_ID,
        wallet_id: WALLET_ID,
        to_wallet_id: null,
        category_id: CAT_ID,
        type: "expense",
        amount: 25_000,
        description: "Indomaret",
        note: null,
        date: "2027-01-05",
        client_id: null,
        receipt_path: `${USER_ID}/${TXN_ID}.jpg`,
        deleted_at: null,
      },
      {
        id: TXN_NO_PHOTO,
        user_id: USER_ID,
        wallet_id: WALLET_ID,
        to_wallet_id: null,
        category_id: CAT_ID,
        type: "expense",
        amount: 10_000,
        description: "Kopi",
        note: null,
        date: "2027-01-06",
        client_id: null,
        receipt_path: null,
        deleted_at: null,
      },
      {
        id: TXN_FOREIGN,
        user_id: OTHER_ID,
        wallet_id: WALLET_ID,
        to_wallet_id: null,
        category_id: CAT_ID,
        type: "expense",
        amount: 99_000,
        description: "Rahasia",
        note: null,
        date: "2027-01-06",
        client_id: null,
        receipt_path: `${OTHER_ID}/${TXN_FOREIGN}.jpg`,
        deleted_at: null,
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

function expenseForm(overrides: Record<string, string> = {}): FormData {
  return form({
    type: "expense",
    wallet_id: WALLET_ID,
    category_id: CAT_ID,
    amount: "45000",
    description: "Indomaret",
    note: "",
    date: "2027-01-05",
    ...overrides,
  });
}

async function seedReceiptObject(fake: ReturnType<typeof setup>, path: string) {
  const storage = (
    fake.supabase as unknown as {
      storage: {
        from: (bucket: string) => {
          upload: (
            path: string,
            body: Uint8Array,
            options?: { contentType?: string; upsert?: boolean },
          ) => Promise<unknown>;
        };
      };
    }
  ).storage;
  await storage
    .from(RECEIPT_BUCKET)
    .upload(path, new Uint8Array([1, 2, 3]), { contentType: "image/jpeg", upsert: true });
}

beforeEach(() => {
  state.current = null;
});

describe("receipt storage helpers", () => {
  it("parses valid image data URLs into bytes and content types", () => {
    const jpeg = parseReceiptDataUrl(IMAGE);
    expect(jpeg).not.toBeNull();
    expect(jpeg?.contentType).toBe("image/jpeg");
    expect(jpeg?.extension).toBe("jpg");
    expect(Buffer.from(jpeg!.bytes).toString()).toBe("fake-jpeg-receipt-bytes");

    const png = parseReceiptDataUrl(PNG_IMAGE);
    expect(png?.contentType).toBe("image/png");
    expect(png?.extension).toBe("png");

    expect(parseReceiptDataUrl("data:text/plain;base64,AAAA")).toBeNull();
    expect(parseReceiptDataUrl("data:image/jpeg;base64,AAAA")).toBeNull();
    expect(parseReceiptDataUrl(null)).toBeNull();
  });

  it("builds per-user object paths and rejects foreign or traversing paths", () => {
    expect(receiptObjectPath(USER_ID, TXN_ID)).toBe(`${USER_ID}/${TXN_ID}.jpg`);
    expect(receiptObjectPath(USER_ID, TXN_ID, "png")).toBe(`${USER_ID}/${TXN_ID}.png`);
    expect(isOwnedReceiptPath(`${USER_ID}/${TXN_ID}.jpg`, USER_ID)).toBe(true);
    expect(isOwnedReceiptPath(`${OTHER_ID}/${TXN_ID}.jpg`, USER_ID)).toBe(false);
    expect(isOwnedReceiptPath(`${USER_ID}/../${OTHER_ID}/x.jpg`, USER_ID)).toBe(false);
    expect(isOwnedReceiptPath(null, USER_ID)).toBe(false);
  });

  it("uploads, signs, and removes objects only inside the caller's folder", async () => {
    const fake = setup();
    const sb = fake.supabase as unknown as ActionClient;

    const uploaded = await uploadReceiptPhoto(sb, {
      userId: USER_ID,
      transactionId: TXN_ID,
      dataUrl: IMAGE,
    });
    expect(uploaded.path).toBe(`${USER_ID}/${TXN_ID}.jpg`);
    const stored = fake.storage.get(`${RECEIPT_BUCKET}/${USER_ID}/${TXN_ID}.jpg`);
    expect(stored?.contentType).toBe("image/jpeg");

    const signed = await createReceiptSignedUrl(sb, USER_ID, `${USER_ID}/${TXN_ID}.jpg`);
    expect(signed).toContain(`${RECEIPT_BUCKET}/${USER_ID}/${TXN_ID}.jpg`);
    expect(await createReceiptSignedUrl(sb, USER_ID, `${OTHER_ID}/${TXN_ID}.jpg`)).toBeNull();
    expect(await createReceiptSignedUrl(sb, USER_ID, `${USER_ID}/missing.jpg`)).toBeNull();

    expect(await removeReceiptObject(sb, `${USER_ID}/${TXN_ID}.jpg`)).toBe(true);
    expect(fake.storage.size).toBe(0);
  });
});

describe("createTransaction with receipt photo", () => {
  it("saves the transaction, uploads the photo, and stores receipt_path", async () => {
    const fake = setup();
    const res = await createTransaction(undefined, expenseForm({ receipt_data_url: IMAGE }));
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/foto struk/i);

    const inserted = fake.tables.transactions.at(-1)!;
    expect(inserted.receipt_path).toBe(`${USER_ID}/${inserted.id}.jpg`);
    const stored = fake.storage.get(`${RECEIPT_BUCKET}/${USER_ID}/${inserted.id}.jpg`);
    expect(stored?.contentType).toBe("image/jpeg");
  });

  it("does not touch storage when no photo is sent", async () => {
    const fake = setup();
    const res = await createTransaction(undefined, expenseForm());
    expect(res?.ok).toBe(true);
    expect(res?.message).toBe("Transaksi berhasil disimpan.");
    expect(fake.storage.size).toBe(0);
    expect(fake.tables.transactions.at(-1)?.receipt_path).toBeUndefined();
  });

  it("rejects an invalid receipt data URL before inserting", async () => {
    const fake = setup();
    const before = fake.tables.transactions.length;
    const res = await createTransaction(undefined, expenseForm({ receipt_data_url: "bukan-gambar" }));
    expect(res?.ok).toBeUndefined();
    expect(res?.message).toMatch(/foto struk tidak valid/i);
    expect(fake.tables.transactions).toHaveLength(before);
    expect(fake.storage.size).toBe(0);
  });

  it("still saves the transaction and removes the orphan object when migration 0017 is missing", async () => {
    const fake = setup(baseTables(), { missingReceiptPathColumn: true });
    const res = await createTransaction(undefined, expenseForm({ receipt_data_url: IMAGE }));
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/foto struk gagal disimpan/i);
    expect(fake.tables.transactions.at(-1)).toMatchObject({ description: "Indomaret" });
    expect(fake.storage.size).toBe(0);
  });
});

describe("deleteTransactionReceipt", () => {
  it("deletes the stored object and clears receipt_path", async () => {
    const fake = setup();
    await seedReceiptObject(fake, `${USER_ID}/${TXN_ID}.jpg`);

    const res = await deleteTransactionReceipt(TXN_ID);
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/foto struk dihapus/i);
    expect(fake.storage.size).toBe(0);
    expect(fake.tables.transactions.find((t) => t.id === TXN_ID)?.receipt_path).toBeNull();
  });

  it("refuses foreign transactions and leaves their objects untouched", async () => {
    const fake = setup();
    await seedReceiptObject(fake, `${OTHER_ID}/${TXN_FOREIGN}.jpg`);

    const res = await deleteTransactionReceipt(TXN_FOREIGN);
    expect(res?.ok).toBe(false);
    expect(res?.message).toBe("Transaksi tidak ditemukan.");
    expect(fake.tables.transactions.find((t) => t.id === TXN_FOREIGN)?.receipt_path).toBe(
      `${OTHER_ID}/${TXN_FOREIGN}.jpg`,
    );
  });

  it("reports when the transaction has no photo or the session is gone", async () => {
    setup();
    const none = await deleteTransactionReceipt(TXN_NO_PHOTO);
    expect(none?.ok).toBe(true);
    expect(none?.message).toMatch(/tidak punya foto struk/i);

    state.current = { userId: null, supabase: {} };
    const noSession = await deleteTransactionReceipt(TXN_ID);
    expect(noSession?.ok).toBe(false);
    expect(noSession?.message).toMatch(/sesi habis/i);
  });

  it("explains that migration 0017 is required when receipt_path is missing", async () => {
    setup(baseTables(), { missingReceiptPathColumn: true });
    const res = await deleteTransactionReceipt(TXN_ID);
    expect(res?.ok).toBe(false);
    expect(res?.message).toMatch(/0017_receipt_photos/);
  });
});

describe("transaction loaders with receipt_path", () => {
  it("loads receipt_path for lists and detail", async () => {
    const fake = setup();
    const sb = fake.supabase as unknown as ActionClient;

    const list = await getTransactionsPageData(sb, USER_ID);
    expect(list.transactions.find((t) => t.id === TXN_ID)?.receiptPath).toBe(
      `${USER_ID}/${TXN_ID}.jpg`,
    );
    expect(list.transactions.find((t) => t.id === TXN_NO_PHOTO)?.receiptPath).toBeNull();

    const detail = await getTransactionById(sb, USER_ID, TXN_ID);
    expect(detail?.receiptPath).toBe(`${USER_ID}/${TXN_ID}.jpg`);
  });

  it("falls back gracefully before migration 0017", async () => {
    const fake = setup(baseTables(), { missingReceiptPathColumn: true });
    const sb = fake.supabase as unknown as ActionClient;

    const list = await getTransactionsPageData(sb, USER_ID);
    expect(list.transactions).toHaveLength(2);
    expect(list.transactions.find((t) => t.id === TXN_ID)?.receiptPath).toBeNull();
    expect(list.transactions.find((t) => t.id === TXN_ID)?.description).toBe("Indomaret");

    const detail = await getTransactionById(sb, USER_ID, TXN_ID);
    expect(detail?.description).toBe("Indomaret");
    expect(detail?.receiptPath).toBeNull();
  });
});
