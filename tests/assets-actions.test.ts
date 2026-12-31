import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER = "99999999-9999-4999-8999-999999999999";
const ASSET_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ASSET_FOREIGN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const WALLET_ID = "22222222-2222-4222-8222-222222222222";
const WALLET_CARD = "33333333-3333-4333-8333-333333333333";
const DEBT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const RECEIVABLE_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const SETTLED_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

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
  createAsset,
  deleteAsset,
  setAssetArchived,
  updateAsset,
} from "@/lib/assets/actions";
import { getAssetsPageData } from "@/lib/data/assets";
import { getDashboardSummary } from "@/lib/data/dashboard";

function baseTables(): Record<string, Row[]> {
  return {
    profiles: [{ id: USER_ID, month_start_day: 1, full_name: "Hasna", meta: {} }],
    wallets: [
      { id: WALLET_ID, user_id: USER_ID, name: "BCA", type: "bank", initial_balance: 5_000_000, archived: false, created_at: "2026-01-01" },
      { id: WALLET_CARD, user_id: USER_ID, name: "Kartu kredit", type: "credit_card", initial_balance: 0, archived: false, created_at: "2026-01-02" },
    ],
    transactions: [
      { id: "t1", user_id: USER_ID, wallet_id: WALLET_CARD, to_wallet_id: null, category_id: null, type: "expense", amount: 1_000_000, description: "Belanja", date: "2026-12-05", deleted_at: null },
    ],
    assets: [
      { id: ASSET_ID, user_id: USER_ID, name: "Rumah", kind: "property", value: 500_000_000, note: "Rumah tinggal", archived: false, created_at: "2026-12-01T00:00:00.000Z" },
      { id: "ffffffff-ffff-4fff-8fff-ffffffffffff", user_id: USER_ID, name: "Motor lama", kind: "vehicle", value: 8_000_000, note: null, archived: true, created_at: "2026-11-01T00:00:00.000Z" },
      { id: ASSET_FOREIGN, user_id: OTHER_USER, name: "Punya orang", kind: "gold", value: 99_000_000, note: null, archived: false, created_at: "2026-12-01T00:00:00.000Z" },
    ],
    debts: [
      { id: DEBT_ID, user_id: USER_ID, kind: "debt", counterparty: "Bank", amount: 100_000_000, due_date: null, settled_at: null, note: null, created_at: "2026-12-01T00:00:00.000Z" },
      { id: RECEIVABLE_ID, user_id: USER_ID, kind: "receivable", counterparty: "Ani", amount: 2_000_000, due_date: null, settled_at: null, note: null, created_at: "2026-12-01T00:00:00.000Z" },
      { id: SETTLED_ID, user_id: USER_ID, kind: "debt", counterparty: "Lunas", amount: 9_000_000, due_date: null, settled_at: "2026-12-02T00:00:00.000Z", note: null, created_at: "2026-12-01T00:00:00.000Z" },
    ],
    budgets: [],
    categories: [
      { id: "cat1", user_id: USER_ID, name: "Belanja", icon: "shopping-bag", type: "expense", archived: false, sort_order: 1 },
    ],
  };
}

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

function setup(tables: Record<string, Row[]> = baseTables(), options: Parameters<typeof createFakeSupabase>[1] = {}) {
  const fake = createFakeSupabase(tables, options);
  state.current = { userId: USER_ID, supabase: fake.supabase };
  return fake;
}

const validAsset = (overrides: Record<string, string> = {}) =>
  form({
    name: "Emas 10 gram",
    kind: "gold",
    value: "12500000",
    note: "Antam",
    ...overrides,
  });

beforeEach(() => {
  state.current = null;
});

describe("asset actions", () => {
  it("creates an asset for the session user", async () => {
    const fake = setup();
    const res = await createAsset(undefined, validAsset());
    expect(res?.ok).toBe(true);
    expect(fake.tables.assets.at(-1)).toMatchObject({
      user_id: USER_ID,
      name: "Emas 10 gram",
      kind: "gold",
      value: 12_500_000,
      note: "Antam",
      archived: false,
    });
  });

  it("accepts an optional note and strips non-digit money formatting", async () => {
    const fake = setup();
    const res = await createAsset(undefined, validAsset({ value: "Rp 7.500.000", note: "" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.assets.at(-1)).toMatchObject({ value: 7_500_000, note: null });
  });

  it("validates input", async () => {
    setup();
    const res = await createAsset(
      undefined,
      validAsset({ name: "", kind: "crypto", value: "0", note: "x".repeat(201) }),
    );
    expect(res?.fields).toMatchObject({
      name: expect.any(String),
      kind: expect.any(String),
      value: expect.any(String),
      note: expect.any(String),
    });
  });

  it("updates an owned asset and never touches another user's asset", async () => {
    const fake = setup();
    const res = await updateAsset(
      undefined,
      validAsset({ id: ASSET_ID, name: "Rumah", kind: "property", value: "650000000", note: "" }),
    );
    expect(res?.ok).toBe(true);
    expect(fake.tables.assets.find((a) => a.id === ASSET_ID)).toMatchObject({
      name: "Rumah",
      kind: "property",
      value: 650_000_000,
      note: null,
    });

    const foreign = await updateAsset(undefined, validAsset({ id: ASSET_FOREIGN, name: "Hack" }));
    expect(foreign?.message).toMatch(/tidak ditemukan/i);
    expect(fake.tables.assets.find((a) => a.id === ASSET_FOREIGN)?.name).toBe("Punya orang");
  });

  it("archives, restores, and deletes owned assets only", async () => {
    const fake = setup();
    expect((await setAssetArchived(ASSET_ID, true))?.ok).toBe(true);
    expect(fake.tables.assets.find((a) => a.id === ASSET_ID)?.archived).toBe(true);
    expect((await setAssetArchived(ASSET_ID, false))?.ok).toBe(true);
    expect(fake.tables.assets.find((a) => a.id === ASSET_ID)?.archived).toBe(false);

    expect((await setAssetArchived(ASSET_FOREIGN, true))?.message).toMatch(/tidak ditemukan/i);
    expect((await deleteAsset(ASSET_ID))?.ok).toBe(true);
    expect(fake.tables.assets.find((a) => a.id === ASSET_ID)).toBeUndefined();
    expect((await deleteAsset(ASSET_FOREIGN))?.message).toMatch(/tidak ditemukan/i);
    expect(fake.tables.assets.find((a) => a.id === ASSET_FOREIGN)).toBeDefined();
  });

  it("rejects malformed ids as not found", async () => {
    setup();
    expect((await updateAsset(undefined, validAsset({ id: "bad" })))?.message).toBe("Aset tidak ditemukan.");
    expect((await setAssetArchived("bad", true))?.message).toBe("Aset tidak ditemukan.");
    expect((await deleteAsset("bad"))?.message).toBe("Aset tidak ditemukan.");
  });

  it("requires a session", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await createAsset(undefined, validAsset()))?.message).toMatch(/sesi habis/i);
    expect((await updateAsset(undefined, validAsset({ id: ASSET_ID })))?.message).toMatch(/sesi habis/i);
    expect((await setAssetArchived(ASSET_ID, true))?.message).toMatch(/sesi habis/i);
    expect((await deleteAsset(ASSET_ID))?.message).toMatch(/sesi habis/i);
  });

  it("explains migration 0015 when the assets table is missing", async () => {
    const fake = setup(baseTables(), { missingAssetsTable: true });
    expect((await createAsset(undefined, validAsset()))?.message).toMatch(/migrasi 0015/i);
    expect((await updateAsset(undefined, validAsset({ id: ASSET_ID })))?.message).toMatch(/migrasi 0015/i);
    expect((await setAssetArchived(ASSET_ID, true))?.message).toMatch(/migrasi 0015/i);
    expect((await deleteAsset(ASSET_ID))?.message).toMatch(/migrasi 0015/i);
    expect(fake.tables.assets).toBeDefined();
  });
});

describe("getAssetsPageData", () => {
  it("computes net worth from active wallets, active assets, open receivables, and open debts", async () => {
    const fake = setup();
    const data = await getAssetsPageData(fake.supabase as never, USER_ID);

    expect(data.assetsAvailable).toBe(true);
    // Dompet: 5.000.000 − 1.000.000 kartu kredit = 4.000.000.
    // Aset aktif: 500.000.000 (motor arsip tidak dihitung).
    // Piutang terbuka: 2.000.000; utang terbuka: 100.000.000 (yang lunas diabaikan).
    expect(data.netWorth).toEqual({
      walletTotal: 4_000_000,
      assetsTotal: 500_000_000,
      receivableOpen: 2_000_000,
      debtOpen: 100_000_000,
      grossAssets: 506_000_000,
      netWorth: 406_000_000,
    });
    expect(data.assetSummary).toEqual({ total: 500_000_000, count: 1, archivedCount: 1 });
    // Aset aktif tampil dulu.
    expect(data.assets.map((a) => a.name)).toEqual(["Rumah", "Motor lama"]);
    expect(data.assets[0]).toMatchObject({ kind: "property", value: 500_000_000 });
  });

  it("falls back gracefully when migration 0015 is not applied yet", async () => {
    const fake = setup(baseTables(), { missingAssetsTable: true });
    const data = await getAssetsPageData(fake.supabase as never, USER_ID);

    expect(data.assetsAvailable).toBe(false);
    expect(data.assets).toEqual([]);
    expect(data.assetSummary).toEqual({ total: 0, count: 0, archivedCount: 0 });
    // Net worth tetap dari dompet + utang/piutang.
    expect(data.netWorth.netWorth).toBe(4_000_000 + 2_000_000 - 100_000_000);
  });
});

describe("getDashboardSummary net worth", () => {
  it("includes net worth and active asset count in the dashboard summary", async () => {
    const fake = setup();
    const summary = await getDashboardSummary(fake.supabase as never, USER_ID, "2026-12-15", {
      month_start_day: 1,
      full_name: "Hasna",
    });
    expect(summary.netWorth.netWorth).toBe(406_000_000);
    expect(summary.netWorth.assetsTotal).toBe(500_000_000);
    expect(summary.assetCount).toBe(1);
  });

  it("keeps the dashboard working before migration 0015", async () => {
    const fake = setup(baseTables(), { missingAssetsTable: true });
    const summary = await getDashboardSummary(fake.supabase as never, USER_ID, "2026-12-15", {
      month_start_day: 1,
      full_name: "Hasna",
    });
    expect(summary.assetCount).toBe(0);
    expect(summary.netWorth.assetsTotal).toBe(0);
    expect(summary.netWorth.netWorth).toBe(4_000_000 + 2_000_000 - 100_000_000);
  });
});
