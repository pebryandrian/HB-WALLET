import { describe, expect, it } from "vitest";

import { summarizeWalletFlow } from "@/lib/finance/wallet-detail";
import { WALLET_CARD_COLORS, isValidCardColor, walletCardStyle } from "@/lib/wallets/types";

describe("summarizeWalletFlow", () => {
  const W = "wallet-a";
  const OTHER = "wallet-b";
  const txns = [
    { type: "income", amount: 500_000, wallet_id: W, to_wallet_id: null },
    { type: "expense", amount: 120_000, wallet_id: W, to_wallet_id: null },
    { type: "transfer", amount: 200_000, wallet_id: W, to_wallet_id: OTHER },
    { type: "transfer", amount: 75_000, wallet_id: OTHER, to_wallet_id: W },
    { type: "expense", amount: 999_000, wallet_id: OTHER, to_wallet_id: null },
  ];

  it("counts direct income/expense and transfers in/out for the wallet", () => {
    expect(summarizeWalletFlow(W, txns)).toEqual({
      income: 500_000,
      expense: 120_000,
      transferIn: 75_000,
      transferOut: 200_000,
      net: 380_000,
      count: 4,
    });
  });

  it("computes a negative net difference when expenses exceed income", () => {
    expect(summarizeWalletFlow(OTHER, txns)).toEqual({
      income: 0,
      expense: 999_000,
      transferIn: 200_000,
      transferOut: 75_000,
      net: -999_000,
      count: 3,
    });
  });

  it("returns zeroes when the wallet has no transactions", () => {
    expect(summarizeWalletFlow("wallet-c", txns)).toEqual({
      income: 0,
      expense: 0,
      transferIn: 0,
      transferOut: 0,
      net: 0,
      count: 0,
    });
  });
});

describe("wallet card colours", () => {
  it("validates hex colours and builds a type-independent gradient override", () => {
    expect(isValidCardColor("#ffd233")).toBe(true);
    expect(isValidCardColor("yellow")).toBe(false);
    expect(isValidCardColor(null)).toBe(false);

    const style = walletCardStyle("#ffd233");
    expect(style?.backgroundColor).toBe("#ffd233");
    expect(String(style?.backgroundImage)).toContain("linear-gradient");
    expect(String(style?.backgroundImage)).toContain("#ffd233");

    expect(walletCardStyle(null)).toBeUndefined();
    expect(walletCardStyle("#abc")).toBeUndefined();
  });

  it("offers curated swatches as valid six-digit hex colours with unique names", () => {
    expect(WALLET_CARD_COLORS.length).toBeGreaterThanOrEqual(5);
    for (const option of WALLET_CARD_COLORS) {
      expect(isValidCardColor(option.value)).toBe(true);
      expect(option.name.length).toBeGreaterThan(0);
    }
    expect(new Set(WALLET_CARD_COLORS.map((c) => c.value)).size).toBe(WALLET_CARD_COLORS.length);
  });
});
