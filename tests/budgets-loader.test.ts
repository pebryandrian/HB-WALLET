import { describe, expect, it } from "vitest";

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import { getBudgetPageData } from "@/lib/data/budgets";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CAT_NEED = "22222222-2222-4222-8222-222222222222";
const CAT_WANT = "33333333-3333-4333-8333-333333333333";

type BudgetSupabase = Parameters<typeof getBudgetPageData>[0];

/** Fake client hanya meniru subset query builder yang dipakai loader. */
function asBudgetClient(fake: ReturnType<typeof createFakeSupabase>): BudgetSupabase {
  return fake.supabase as unknown as BudgetSupabase;
}

// Mei 2026, gajian tanggal 1 → periode 1–31 Mei 2026.
const ANCHOR = "2026-05-15";

function baseTables(): Record<string, Row[]> {
  return {
    profiles: [{ id: USER_ID, month_start_day: 1, meta: null }],
    categories: [
      { id: CAT_NEED, user_id: USER_ID, name: "Makan", icon: "utensils", type: "expense", archived: false, bucket: "need", sort_order: 1 },
      { id: CAT_WANT, user_id: USER_ID, name: "Hiburan", icon: "gamepad-2", type: "expense", archived: false, bucket: "want", sort_order: 2 },
      { id: "44444444-4444-4444-8444-444444444444", user_id: USER_ID, name: "Gaji", icon: "banknote", type: "income", archived: false, bucket: null, sort_order: 1 },
    ],
    budgets: [],
    transactions: [
      { id: "t1", user_id: USER_ID, wallet_id: "w", type: "income", category_id: null, amount: 8_000_000, date: "2026-05-01", deleted_at: null },
      { id: "t2", user_id: USER_ID, wallet_id: "w", type: "expense", category_id: CAT_NEED, amount: 1_500_000, date: "2026-05-03", deleted_at: null },
      { id: "t3", user_id: USER_ID, wallet_id: "w", type: "expense", category_id: CAT_WANT, amount: 3_000_000, date: "2026-05-04", deleted_at: null },
      { id: "t4", user_id: USER_ID, wallet_id: "w", type: "expense", category_id: null, amount: 200_000, date: "2026-05-05", deleted_at: null },
    ],
  };
}

describe("getBudgetPageData — bucket 50/30/20", () => {
  it("menghitung pemasukan, target, terpakai, dan pengeluaran tanpa bucket", async () => {
    const fake = createFakeSupabase(baseTables());
    const data = await getBudgetPageData(
      asBudgetClient(fake),
      USER_ID,
      ANCHOR,
      { month_start_day: 1, meta: { bucketRule: { need: 50, want: 30, saving: 20 } } },
    );

    expect(data.bucketsAvailable).toBe(true);
    expect(data.income).toBe(8_000_000);
    expect(data.totalSpent).toBe(4_700_000);
    expect(data.bucketRatios).toEqual({ need: 50, want: 30, saving: 20 });
    expect(data.categoryBucket.get(CAT_NEED)).toBe("need");
    expect(data.categoryBucket.get(CAT_WANT)).toBe("want");

    const [need, want, saving] = data.bucketOverview.items;
    expect(need).toMatchObject({ target: 4_000_000, spent: 1_500_000, status: "aman" });
    expect(want).toMatchObject({ target: 2_400_000, spent: 3_000_000, status: "lewat" });
    expect(saving).toMatchObject({ target: 1_600_000, spent: 0 });
    expect(data.bucketOverview.unassigned).toBe(200_000);
  });

  it("memakai default 50/30/20 bila porsi di meta belum diatur", async () => {
    const fake = createFakeSupabase(baseTables());
    const data = await getBudgetPageData(asBudgetClient(fake), USER_ID, ANCHOR, { month_start_day: 1, meta: null });
    expect(data.bucketRatios).toEqual({ need: 50, want: 30, saving: 20 });
    expect(data.bucketOverview.items.map((i) => i.target)).toEqual([4_000_000, 2_400_000, 1_600_000]);
  });

  it("tetap memuat halaman bila kolom categories.bucket belum ada (migrasi 0014 belum diterapkan)", async () => {
    const fake = createFakeSupabase(baseTables(), { missingBucketColumn: true });
    const data = await getBudgetPageData(asBudgetClient(fake), USER_ID, ANCHOR, { month_start_day: 1, meta: null });

    expect(data.bucketsAvailable).toBe(false);
    expect(data.categories.every((c) => c.bucket === null)).toBe(true);
    expect(data.bucketOverview.unassigned).toBe(4_700_000);
    expect(data.totalSpent).toBe(4_700_000);
  });
});
