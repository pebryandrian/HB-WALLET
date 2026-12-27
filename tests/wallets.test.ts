import { describe, expect, it } from "vitest";

import { WALLET_TYPE_HINT, WALLET_TYPE_LABEL, isLiability } from "@/lib/wallets/types";
import { CATEGORY_ICON_CHOICES, CATEGORY_ICON_LABEL, ICON_MAP, iconFor, renderIcon } from "@/lib/icons";
import type { WalletType } from "@/types/db";

const ALL_TYPES: WalletType[] = ["cash", "bank", "ewallet", "credit_card", "paylater"];

describe("jenis dompet", () => {
  it("semua tipe punya label & hint", () => {
    for (const t of ALL_TYPES) {
      expect(WALLET_TYPE_LABEL[t]).toBeTruthy();
      expect(WALLET_TYPE_HINT[t]).toBeTruthy();
    }
  });

  it("kartu kredit & paylater dianggap liabilitas", () => {
    expect(isLiability("credit_card")).toBe(true);
    expect(isLiability("paylater")).toBe(true);
    expect(isLiability("cash")).toBe(false);
    expect(isLiability("bank")).toBe(false);
    expect(isLiability("ewallet")).toBe(false);
  });
});

describe("ikon kategori", () => {
  it("kunci bawaan seed tersedia di ICON_MAP", () => {
    const seeded = [
      "utensils",
      "bike",
      "shopping-bag",
      "receipt",
      "gamepad-2",
      "heart-pulse",
      "users",
      "graduation-cap",
      "hand-heart",
      "tag",
      "banknote",
      "gift",
      "coins",
    ];
    for (const key of seeded) {
      expect(ICON_MAP[key], `ikon "${key}" tidak ditemukan`).toBeDefined();
    }
  });

  it("kunci tak dikenal jatuh ke ikon default", () => {
    expect(iconFor("tidak-ada")).toBe(ICON_MAP.tag);
    expect(iconFor(null)).toBe(ICON_MAP.tag);
  });

  it("renderIcon menghasilkan elemen React", () => {
    const el = renderIcon("utensils", "size-4");
    expect(el).toBeTruthy();
    expect(typeof el).toBe("object");
  });

  it("semua pilihan ikon form ada di ICON_MAP dan punya label", () => {
    for (const key of CATEGORY_ICON_CHOICES) {
      expect(ICON_MAP[key], `ikon "${key}" tidak ditemukan di ICON_MAP`).toBeDefined();
      expect(CATEGORY_ICON_LABEL[key], `label "${key}" kosong`).toBeTruthy();
    }
  });

  it("pilihan ikon tidak punya duplikat", () => {
    expect(new Set(CATEGORY_ICON_CHOICES).size).toBe(CATEGORY_ICON_CHOICES.length);
  });
});
