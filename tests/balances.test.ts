import { describe, expect, it } from "vitest";

import { balanceMap, spentOnDate, totalBalance, walletBalance, type TxLike } from "@/lib/finance/balances";

describe("walletBalance", () => {
  const a = { id: "a", initial_balance: 100_000 };
  const b = { id: "b", initial_balance: 0 };

  it("menghitung pemasukan, pengeluaran, dan transfer per dompet", () => {
    const txns: TxLike[] = [
      { wallet_id: "a", type: "income", amount: 1_000_000 },
      { wallet_id: "a", type: "expense", amount: 250_000 },
      { wallet_id: "a", to_wallet_id: "b", type: "transfer", amount: 300_000 },
    ];
    expect(walletBalance(a, txns)).toBe(550_000);
    expect(walletBalance(b, txns)).toBe(300_000);
  });

  it("mengabaikan transaksi dompet lain", () => {
    expect(walletBalance(b, [{ wallet_id: "a", type: "expense", amount: 50_000 }])).toBe(0);
  });

  it("kartu kredit bisa bernilai negatif", () => {
    expect(walletBalance({ id: "cc", initial_balance: 0 }, [{ wallet_id: "cc", type: "expense", amount: 75_000 }])).toBe(-75_000);
  });
});

describe("totalBalance & balanceMap", () => {
  const wallets = [
    { id: "a", initial_balance: 100_000 },
    { id: "b", initial_balance: 0 },
    { id: "arsip", initial_balance: 50_000, archived: true },
  ];
  const txns: TxLike[] = [
    { wallet_id: "a", type: "expense", amount: 40_000 },
    { wallet_id: "b", to_wallet_id: "a", type: "transfer", amount: 25_000 },
    { wallet_id: "x", type: "income", amount: 999 } as TxLike, // dompet tak dikenal
  ];

  it("transfer netral terhadap total, dompet arsip tidak dihitung", () => {
    // a: 100.000 - 40.000 + 25.000 = 85.000; b: -25.000; total 60.000
    expect(totalBalance(wallets, txns)).toBe(60_000);
  });

  it("balanceMap memuat semua dompet termasuk arsip", () => {
    const map = balanceMap(wallets, []);
    expect(map.get("arsip")).toBe(50_000);
    expect(map.get("a")).toBe(100_000);
  });
});

describe("spentOnDate", () => {
  it("hanya pengeluaran di tanggal itu", () => {
    const txns: TxLike[] = [
      { wallet_id: "a", type: "expense", amount: 12_000, date: "2026-01-05" },
      { wallet_id: "a", type: "expense", amount: 8_000, date: "2026-01-05" },
      { wallet_id: "a", type: "income", amount: 100_000, date: "2026-01-05" },
      { wallet_id: "a", type: "expense", amount: 30_000, date: "2026-01-06" },
    ];
    expect(spentOnDate(txns, "2026-01-05")).toBe(20_000);
  });
});
