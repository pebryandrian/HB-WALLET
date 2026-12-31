import { describe, expect, it } from "vitest";

import {
  ASSET_KINDS,
  ASSET_KIND_META,
  computeNetWorth,
  normalizeAssetKind,
  summarizeAssets,
} from "@/lib/finance/assets";

describe("aset & kekayaan bersih", () => {
  it("setiap jenis aset punya metadata lengkap", () => {
    for (const kind of ASSET_KINDS) {
      const meta = ASSET_KIND_META[kind];
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.color).toMatch(/^bg-/);
    }
    expect(ASSET_KINDS).toEqual(["property", "vehicle", "gold", "investment", "other"]);
  });

  it("normalizeAssetKind hanya menerima jenis yang dikenal", () => {
    expect(normalizeAssetKind("property")).toBe("property");
    expect(normalizeAssetKind("gold")).toBe("gold");
    expect(normalizeAssetKind("crypto")).toBeNull();
    expect(normalizeAssetKind(null)).toBeNull();
    expect(normalizeAssetKind(42)).toBeNull();
  });

  it("summarizeAssets menghitung aset aktif dan mengabaikan arsip", () => {
    const summary = summarizeAssets([
      { kind: "property", value: 500_000_000, archived: false },
      { kind: "gold", value: 12_500_000.4, archived: false },
      { kind: "vehicle", value: 80_000_000, archived: true },
      { kind: "investment", value: 0, archived: false },
    ]);
    expect(summary).toEqual({ total: 512_500_000, count: 3, archivedCount: 1 });
  });

  it("aset tanpa nilai negatif dihitung nol", () => {
    const summary = summarizeAssets([{ kind: "other", value: -50_000, archived: false }]);
    expect(summary.total).toBe(0);
    expect(summary.count).toBe(1);
  });

  it("computeNetWorth = dompet + aset + piutang − utang", () => {
    const nw = computeNetWorth({
      walletTotal: 7_500_000,
      assetsTotal: 500_000_000,
      receivableOpen: 2_000_000,
      debtOpen: 150_000_000,
    });
    expect(nw.grossAssets).toBe(509_500_000);
    expect(nw.netWorth).toBe(359_500_000);
  });

  it("computeNetWorth bisa negatif bila utang melebihi harta", () => {
    const nw = computeNetWorth({
      walletTotal: -1_500_000, // kartu kredit
      assetsTotal: 0,
      receivableOpen: 0,
      debtOpen: 5_000_000,
    });
    expect(nw.netWorth).toBe(-6_500_000);
    expect(nw.walletTotal).toBe(-1_500_000);
  });

  it("nilai piutang/utang negatif dijepit ke nol", () => {
    const nw = computeNetWorth({
      walletTotal: 1_000_000,
      assetsTotal: -100,
      receivableOpen: -200,
      debtOpen: -300,
    });
    expect(nw).toMatchObject({
      assetsTotal: 0,
      receivableOpen: 0,
      debtOpen: 0,
      netWorth: 1_000_000,
    });
  });
});
