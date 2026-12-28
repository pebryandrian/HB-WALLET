import { describe, expect, it } from "vitest";

import { dbErrorCode, isMissingBucketColumn, isMissingDescriptionColumn, isUniqueViolation, mapDbError } from "@/lib/errors";

describe("db error helpers", () => {
  it("extracts string codes only", () => {
    expect(dbErrorCode({ code: "23505" })).toBe("23505");
    expect(dbErrorCode({ code: "" })).toBeNull();
    expect(dbErrorCode({ code: 42 })).toBeNull();
    expect(dbErrorCode(null)).toBeNull();
    expect(dbErrorCode("boom")).toBeNull();
  });

  it("detects missing description column errors only", () => {
    expect(
      isMissingDescriptionColumn({ code: "42703", message: "column transactions.description does not exist" }),
    ).toBe(true);
    expect(isMissingDescriptionColumn({ code: "42703", message: 'column transactions.other does not exist' })).toBe(false);
    expect(isMissingDescriptionColumn({ code: "23505", message: "column transactions.description does not exist" })).toBe(false);
    expect(isMissingDescriptionColumn({ code: "42703" })).toBe(false);
    expect(isMissingDescriptionColumn(null)).toBe(false);
  });

  it("detects missing bucket column errors only", () => {
    expect(isMissingBucketColumn({ code: "42703", message: 'column "bucket" does not exist' })).toBe(true);
    expect(isMissingBucketColumn({ code: "42703", message: "column categories.bucket does not exist" })).toBe(true);
    expect(
      isMissingBucketColumn({ code: "PGRST204", message: "Could not find the 'bucket' column of 'categories' in the schema cache" }),
    ).toBe(true);
    expect(isMissingBucketColumn({ code: "42703", message: "column categories.other does not exist" })).toBe(false);
    expect(isMissingBucketColumn({ code: "23505", message: "column bucket" })).toBe(false);
    expect(isMissingBucketColumn(null)).toBe(false);
  });

  it("detects unique violations", () => {
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
    expect(isUniqueViolation({ code: "23503" })).toBe(false);
  });

  it("maps known codes to safe Indonesian messages", () => {
    expect(mapDbError({ code: "23505" }, "fallback")).toBe("Data yang sama sudah ada.");
    expect(mapDbError({ code: "23503" }, "fallback")).toBe("Data ini masih dipakai di data lain.");
    expect(mapDbError({ code: "42501" }, "fallback")).toBe("Kamu tidak punya akses untuk tindakan ini.");
  });

  it("falls back without leaking raw database text", () => {
    const raw = { code: "XX000", message: "relation \"public.wallets\" does not exist at character 42" };
    const mapped = mapDbError(raw, "Gagal menyimpan dompet.");
    expect(mapped).toBe("Gagal menyimpan dompet.");
    expect(mapped).not.toContain("relation");
  });
});
