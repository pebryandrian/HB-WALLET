import { describe, expect, it } from "vitest";

import { buildBucketBudgetTemplate, worstStatus } from "@/lib/finance/budget-template";
import { DEFAULT_BUCKET_RATIOS } from "@/lib/finance/buckets";

const CATS = [
  { id: "makan", name: "Makan", bucket: "need" as const },
  { id: "transport", name: "Transport", bucket: "need" as const },
  { id: "hiburan", name: "Hiburan", bucket: "want" as const },
  { id: "donasi", name: "Donasi", bucket: "saving" as const },
];

describe("buildBucketBudgetTemplate", () => {
  it("splits each bucket evenly across active categories and floors to thousands", () => {
    const plan = buildBucketBudgetTemplate({
      income: 10_000_000,
      ratios: DEFAULT_BUCKET_RATIOS,
      categories: CATS,
      existingCategoryIds: [],
    });
    // need 50% = 5jt split across 2 = 2.5jt; want 30% = 3jt; saving 20% = 2jt.
    expect(plan.entries).toEqual([
      { categoryId: "makan", name: "Makan", bucket: "need", amount: 2_500_000 },
      { categoryId: "transport", name: "Transport", bucket: "need", amount: 2_500_000 },
      { categoryId: "hiburan", name: "Hiburan", bucket: "want", amount: 3_000_000 },
      { categoryId: "donasi", name: "Donasi", bucket: "saving", amount: 2_000_000 },
    ]);
    expect(plan.withoutBucket).toEqual([]);
    expect(plan.skippedExisting).toEqual([]);
    expect(plan.skippedSmall).toEqual([]);
  });

  it("skips categories that already have a budget this month", () => {
    const plan = buildBucketBudgetTemplate({
      income: 10_000_000,
      ratios: DEFAULT_BUCKET_RATIOS,
      categories: CATS,
      existingCategoryIds: ["makan"],
    });
    expect(plan.entries.map((e) => e.categoryId)).toEqual(["transport", "hiburan", "donasi"]);
    // Transport now takes the whole need bucket (2 categories → 1 remaining).
    expect(plan.entries[0].amount).toBe(5_000_000);
    expect(plan.skippedExisting.map((c) => c.id)).toEqual(["makan"]);
  });

  it("reports categories without a bucket and ignores archived/income categories", () => {
    const plan = buildBucketBudgetTemplate({
      income: 1_000_000,
      ratios: DEFAULT_BUCKET_RATIOS,
      categories: [
        ...CATS,
        { id: "lain", name: "Lainnya", bucket: null },
        { id: "arsip", name: "Arsip", bucket: "need", archived: true },
        { id: "gaji", name: "Gaji", bucket: null, type: "income" },
      ],
      existingCategoryIds: [],
    });
    expect(plan.withoutBucket.map((c) => c.id)).toEqual(["lain"]);
    expect(plan.entries.find((e) => e.categoryId === "arsip")).toBeUndefined();
    expect(plan.entries.find((e) => e.categoryId === "gaji")).toBeUndefined();
  });

  it("returns nothing for zero income and skips allocations below Rp1.000", () => {
    expect(
      buildBucketBudgetTemplate({
        income: 0,
        ratios: DEFAULT_BUCKET_RATIOS,
        categories: CATS,
        existingCategoryIds: [],
      }).entries,
    ).toEqual([]);

    const tiny = buildBucketBudgetTemplate({
      income: 10_000,
      ratios: DEFAULT_BUCKET_RATIOS,
      categories: CATS,
      existingCategoryIds: [],
    });
    // need 50% = 5rb split over 2 = 2.5rb → 2rb each; want 3rb; saving 2rb.
    expect(tiny.entries).toHaveLength(4);
    expect(tiny.entries.find((e) => e.categoryId === "makan")?.amount).toBe(2_000);

    const tooSmall = buildBucketBudgetTemplate({
      income: 1_000,
      ratios: DEFAULT_BUCKET_RATIOS,
      categories: CATS,
      existingCategoryIds: [],
    });
    expect(tooSmall.entries).toEqual([]);
    expect(tooSmall.skippedSmall.length).toBeGreaterThan(0);
  });

  it("picks the worst budget status", () => {
    expect(worstStatus(["aman", "waspada"])).toBe("waspada");
    expect(worstStatus(["aman", "lewat", "waspada"])).toBe("lewat");
    expect(worstStatus([])).toBe("aman");
  });
});
