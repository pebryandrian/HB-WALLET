import { describe, expect, it } from "vitest";

import {
  BUCKET_KEYS,
  DEFAULT_BUCKET_RATIOS,
  computeBucketOverview,
  normalizeBucket,
  resolveBucketRatios,
  type BucketKey,
} from "@/lib/finance/buckets";

const categoryBucket = new Map<string, BucketKey | null>([
  ["makan", "need"],
  ["hiburan", "want"],
  ["donasi", "saving"],
  ["tanpa", null],
]);

describe("bucket 50/30/20", () => {
  it("default 50/30/20 dan tiga kunci tetap", () => {
    expect(DEFAULT_BUCKET_RATIOS).toEqual({ need: 50, want: 30, saving: 20 });
    expect(BUCKET_KEYS).toEqual(["need", "want", "saving"]);
  });

  it("normalizeBucket hanya menerima nilai yang dikenal", () => {
    expect(normalizeBucket("need")).toBe("need");
    expect(normalizeBucket("want")).toBe("want");
    expect(normalizeBucket("saving")).toBe("saving");
    expect(normalizeBucket("other")).toBeNull();
    expect(normalizeBucket(null)).toBeNull();
    expect(normalizeBucket(undefined)).toBeNull();
  });

  it("resolveBucketRatios memakai default bila meta rusak", () => {
    expect(resolveBucketRatios(undefined)).toEqual(DEFAULT_BUCKET_RATIOS);
    expect(resolveBucketRatios("bukan objek")).toEqual(DEFAULT_BUCKET_RATIOS);
    expect(resolveBucketRatios({ bucketRule: { need: 90, want: 5, saving: 5 } })).toEqual({
      need: 90,
      want: 5,
      saving: 5,
    });
    expect(resolveBucketRatios({ bucketRule: { need: 90, want: 5, saving: 10 } })).toEqual(DEFAULT_BUCKET_RATIOS);
    expect(resolveBucketRatios({ bucketRule: { need: -1, want: 50, saving: 51 } })).toEqual(DEFAULT_BUCKET_RATIOS);
  });

  it("menghitung target tiap keranjang dari pemasukan dan terpakai per kategori", () => {
    const overview = computeBucketOverview({
      income: 10_000_000,
      ratios: DEFAULT_BUCKET_RATIOS,
      categoryBucket,
      transactions: [
        { type: "income", category_id: null, amount: 10_000_000 },
        { type: "expense", category_id: "makan", amount: 2_000_000 },
        { type: "expense", category_id: "makan", amount: 1_000_000 },
        { type: "expense", category_id: "hiburan", amount: 4_000_000 },
        { type: "expense", category_id: "donasi", amount: 1_000_000 },
        { type: "expense", category_id: "tanpa", amount: 500_000 },
        { type: "expense", category_id: null, amount: 250_000 },
        { type: "transfer", category_id: null, amount: 9_999_999 },
      ],
    });

    expect(overview.income).toBe(10_000_000);
    expect(overview.unassigned).toBe(750_000);
    expect(overview.items.map((i) => i.key)).toEqual(["need", "want", "saving"]);

    const [need, want, saving] = overview.items;
    expect(need).toMatchObject({ target: 5_000_000, spent: 3_000_000, remaining: 2_000_000, status: "aman" });
    expect(need.percent).toBe(50);
    // 4jt dari target 3jt = 133% → lewat
    expect(want).toMatchObject({ target: 3_000_000, spent: 4_000_000, remaining: -1_000_000, status: "lewat" });
    expect(saving).toMatchObject({ target: 2_000_000, spent: 1_000_000, remaining: 1_000_000, status: "aman" });
  });

  it("status waspada mulai 80% dan lewat saat 100%", () => {
    const overview = computeBucketOverview({
      income: 1_000_000,
      ratios: { need: 50, want: 30, saving: 20 },
      categoryBucket,
      transactions: [
        { type: "expense", category_id: "makan", amount: 400_000 }, // 80% dari 500rb
        { type: "expense", category_id: "hiburan", amount: 300_000 }, // 100% dari 300rb
      ],
    });
    const [need, want, saving] = overview.items;
    expect(need.status).toBe("waspada");
    expect(want.status).toBe("lewat");
    expect(saving.status).toBe("aman");
    expect(saving.ratio).toBe(0);
  });

  it("tanpa pemasukan: target nol, pengeluaran apa pun dianggap lewat", () => {
    const kosong = computeBucketOverview({
      income: 0,
      ratios: DEFAULT_BUCKET_RATIOS,
      categoryBucket,
      transactions: [],
    });
    expect(kosong.income).toBe(0);
    expect(kosong.items.every((i) => i.target === 0 && i.status === "aman")).toBe(true);

    const adaBelanja = computeBucketOverview({
      income: 0,
      ratios: DEFAULT_BUCKET_RATIOS,
      categoryBucket,
      transactions: [{ type: "expense", category_id: "makan", amount: 50_000 }],
    });
    expect(adaBelanja.items[0].status).toBe("lewat");
    expect(adaBelanja.items[0].remaining).toBe(-50_000);
  });

  it("porsi kustom mengubah target", () => {
    const overview = computeBucketOverview({
      income: 4_000_000,
      ratios: { need: 40, want: 40, saving: 20 },
      categoryBucket,
      transactions: [],
    });
    expect(overview.items.map((i) => i.target)).toEqual([1_600_000, 1_600_000, 800_000]);
    expect(overview.ratios).toEqual({ need: 40, want: 40, saving: 20 });
  });
});
