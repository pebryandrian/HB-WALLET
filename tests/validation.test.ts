import { describe, expect, it } from "vitest";

import type { TransactionType } from "@/types/db";
import { MAX_AMOUNT, assetSchema, budgetSchema, isRealISODate, isValidMonthStart, transactionSchema } from "@/lib/validation";

const walletId = "11111111-1111-4111-8111-111111111111";
const categoryId = "22222222-2222-4222-8222-222222222222";
const otherCategoryId = "33333333-3333-4333-8333-333333333333";

function input(overrides: Record<string, unknown> = {}) {
  return {
    type: "expense",
    wallet_id: walletId,
    category_id: categoryId,
    amount: 25_000,
    description: "Makan siang",
    date: "2026-05-12",
    ...overrides,
  };
}

describe("month and date guards", () => {
  it("rejects impossible ISO dates", () => {
    expect(isRealISODate("2026-02-31")).toBe(false);
    expect(isRealISODate("2026-13-01")).toBe(false);
    expect(isRealISODate("2026-00-10")).toBe(false);
    expect(isRealISODate("2026-02-28")).toBe(true);
    expect(isRealISODate("2028-02-29")).toBe(true);
    expect(isRealISODate("12-05-2026")).toBe(false);
  });

  it("validates label months strictly", () => {
    expect(isValidMonthStart("2026-05-01")).toBe(true);
    expect(isValidMonthStart("2026-13-01")).toBe(false);
    expect(isValidMonthStart("2026-00-01")).toBe(false);
    expect(isValidMonthStart("2026-05-02")).toBe(false);
    expect(isValidMonthStart(undefined)).toBe(false);
  });

  it("budgetSchema rejects month 13", () => {
    const res = budgetSchema.safeParse({ category_id: null, month: "2026-13-01", amount: 100_000, rollover: false });
    expect(res.success).toBe(false);
  });

  it("assetSchema validates name, kind, value, and note", () => {
    expect(assetSchema.safeParse({ name: "Rumah", kind: "property", value: 500_000_000 }).success).toBe(true);
    expect(assetSchema.safeParse({ name: "  Emas  ", kind: "gold", value: 1_000_000, note: "  Antam " }).success).toBe(true);
    expect(assetSchema.safeParse({ name: "", kind: "gold", value: 1_000_000 }).success).toBe(false);
    expect(assetSchema.safeParse({ name: "X", kind: "crypto", value: 1_000_000 }).success).toBe(false);
    expect(assetSchema.safeParse({ name: "X", kind: "other", value: 0 }).success).toBe(false);
    expect(assetSchema.safeParse({ name: "X", kind: "other", value: -5 }).success).toBe(false);
    expect(assetSchema.safeParse({ name: "X", kind: "other", value: 10.5 }).success).toBe(false);
    expect(assetSchema.safeParse({ name: "X", kind: "other", value: MAX_AMOUNT + 1 }).success).toBe(false);
    expect(assetSchema.safeParse({ name: "X", kind: "other", value: 1000, note: "a".repeat(201) }).success).toBe(false);
  });
});

describe("transactionSchema", () => {
  it("accepts a valid expense and income", () => {
    expect(transactionSchema.safeParse(input()).success).toBe(true);
    expect(transactionSchema.safeParse(input({ type: "income", description: "Gaji" })).success).toBe(true);
  });

  it("requires a description", () => {
    const empty = transactionSchema.safeParse(input({ description: "   " }));
    expect(empty.success).toBe(false);
    if (!empty.success) {
      expect(empty.error.issues.some((i) => i.path.join(".") === "description")).toBe(true);
    }
    expect(transactionSchema.safeParse(input({ description: undefined })).success).toBe(false);
  });

  it("rejects too-long descriptions and notes", () => {
    expect(transactionSchema.safeParse(input({ description: "a".repeat(201) })).success).toBe(false);
    expect(transactionSchema.safeParse(input({ note: "a".repeat(201) })).success).toBe(false);
  });

  it("accepts an optional note and trims it", () => {
    const parsed = transactionSchema.safeParse(input({ note: "  bareng teman  " }));
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.note).toBe("bareng teman");
  });

  it("rejects zero, negative, decimal, and oversized amounts", () => {
    expect(transactionSchema.safeParse(input({ amount: 0 })).success).toBe(false);
    expect(transactionSchema.safeParse(input({ amount: -5_000 })).success).toBe(false);
    expect(transactionSchema.safeParse(input({ amount: 10_000.5 })).success).toBe(false);
    expect(transactionSchema.safeParse(input({ amount: MAX_AMOUNT + 1 })).success).toBe(false);
  });

  it("requires a category for income and expense", () => {
    expect(transactionSchema.safeParse(input({ category_id: null })).success).toBe(false);
    expect(transactionSchema.safeParse(input({ category_id: otherCategoryId })).success).toBe(true);
  });

  it("rejects malformed dates and UUIDs", () => {
    expect(transactionSchema.safeParse(input({ date: "12-05-2026" })).success).toBe(false);
    expect(transactionSchema.safeParse(input({ wallet_id: "not-a-uuid" })).success).toBe(false);
    expect(transactionSchema.safeParse(input({ category_id: "not-a-uuid" })).success).toBe(false);
  });

  it("rejects a transfer without target and accepts a valid transfer", () => {
    expect(transactionSchema.safeParse(input({ type: "transfer", category_id: null })).success).toBe(false);
    const valid = transactionSchema.safeParse(
      input({ type: "transfer", category_id: null, to_wallet_id: otherCategoryId }),
    );
    expect(valid.success).toBe(true);
    expect(
      transactionSchema.safeParse(
        input({ type: "transfer", category_id: null, to_wallet_id: walletId }),
      ).success,
    ).toBe(false);
    expect(
      transactionSchema.safeParse(
        input({ type: "transfer", category_id: categoryId, to_wallet_id: otherCategoryId }),
      ).success,
    ).toBe(false);
  });

  it("only allows the three known transaction types", () => {
    for (const t of ["expense", "income", "transfer"] satisfies TransactionType[]) {
      expect(input({ type: t, category_id: t === "transfer" ? null : categoryId, to_wallet_id: t === "transfer" ? otherCategoryId : undefined }).type).toBe(t);
    }
    expect(transactionSchema.safeParse(input({ type: "refund" })).success).toBe(false);
  });
});
