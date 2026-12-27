import { describe, expect, it } from "vitest";

import {
  budgetStatus,
  computeBudgets,
  computeBudgetsWithRollover,
  detectThresholdCrossings,
  thresholdMessage,
  thresholdNotificationKey,
} from "@/lib/finance/budget";
import type { Transaction } from "@/types/db";

const expense = (category_id: string | null, amount: number): Pick<Transaction, "type" | "category_id" | "amount"> => ({
  type: "expense",
  category_id,
  amount,
});
const income = (amount: number): Pick<Transaction, "type" | "category_id" | "amount"> => ({
  type: "income",
  category_id: null,
  amount,
});

describe("budgetStatus", () => {
  it("aman di bawah 80%", () => expect(budgetStatus(0.5)).toBe("aman"));
  it("waspada mulai 80%", () => expect(budgetStatus(0.8)).toBe("waspada"));
  it("lewat saat 100%", () => {
    expect(budgetStatus(1)).toBe("lewat");
    expect(budgetStatus(1.04)).toBe("lewat");
  });
});

describe("computeBudgets", () => {
  const budgets = [
    { category_id: "makan", amount: 1_500_000, rollover: false },
    { category_id: null, amount: 3_000_000, rollover: false },
  ];

  it("menghitung pengeluaran per kategori dan total", () => {
    const progress = computeBudgets(
      budgets,
      [expense("makan", 600_000), expense("makan", 150_000), expense("transport", 50_000)],
      (id) => (id === "makan" ? "Makan" : "Total"),
    );
    const makan = progress.find((p) => p.categoryId === "makan")!;
    const total = progress.find((p) => p.categoryId === null)!;

    expect(makan.spent).toBe(750_000);
    expect(makan.remaining).toBe(750_000);
    expect(makan.percent).toBe(50);
    expect(total.spent).toBe(800_000);
    expect(total.remaining).toBe(2_200_000);
  });

  it("pemasukan dan transfer tidak memakai budget", () => {
    const progress = computeBudgets(
      [{ category_id: null, amount: 1_000_000, rollover: false }],
      [income(5_000_000), { ...expense("x", 100_000), type: "transfer" }],
    );
    expect(progress[0].spent).toBe(0);
  });

  it("over budget menghasilkan rasio > 1 dan status lewat", () => {
    const [p] = computeBudgets([{ category_id: "hiburan", amount: 100_000, rollover: false }], [
      expense("hiburan", 250_000),
    ]);
    expect(p.ratio).toBe(2.5);
    expect(p.status).toBe("lewat");
    expect(p.remaining).toBe(-150_000);
  });

  it("budget bernilai 0 dengan pengeluaran = over budget, tanpa NaN", () => {
    const [p] = computeBudgets([{ category_id: "x", amount: 0, rollover: false }], [expense("x", 10_000)]);
    expect(Number.isNaN(p.ratio)).toBe(false);
    expect(p.status).toBe("lewat");
  });

  it("kategori tanpa budget tidak masuk progres; pengeluaran kategori lain tidak dihitung", () => {
    const progress = computeBudgets([{ category_id: "makan", amount: 100_000, rollover: false }], [
      expense("transport", 50_000),
    ]);
    expect(progress).toHaveLength(1);
    expect(progress[0].spent).toBe(0);
  });
});

describe("computeBudgetsWithRollover", () => {
  const prevBudgets = [
    { category_id: "makan", amount: 1_000_000, rollover: true },
    { category_id: "hiburan", amount: 500_000, rollover: false },
  ];

  it("sisa budget periode lalu dibawa saat rollover aktif", () => {
    const [makan] = computeBudgetsWithRollover({
      currentBudgets: [{ category_id: "makan", amount: 1_000_000, rollover: true }],
      previousBudgets: prevBudgets,
      currentTransactions: [],
      previousTransactions: [expense("makan", 750_000)],
    });
    expect(makan.carryOver).toBe(250_000);
    expect(makan.effective).toBe(1_250_000);
  });

  it("tidak membawa sisa bila rollover mati", () => {
    const [hiburan] = computeBudgetsWithRollover({
      currentBudgets: [{ category_id: "hiburan", amount: 500_000, rollover: false }],
      previousBudgets: prevBudgets,
      currentTransactions: [],
      previousTransactions: [expense("hiburan", 100_000)],
    });
    expect(hiburan.carryOver).toBe(0);
    expect(hiburan.effective).toBe(500_000);
  });

  it("defisit periode lalu ikut mengurangi plafon", () => {
    const [makan] = computeBudgetsWithRollover({
      currentBudgets: [{ category_id: "makan", amount: 1_000_000, rollover: true }],
      previousBudgets: prevBudgets,
      currentTransactions: [],
      previousTransactions: [expense("makan", 1_200_000)],
    });
    expect(makan.carryOver).toBe(-200_000);
    expect(makan.effective).toBe(800_000);
  });

  it("tidak ada budget periode lalu → tidak ada carry", () => {
    const [makan] = computeBudgetsWithRollover({
      currentBudgets: [{ category_id: "makan", amount: 1_000_000, rollover: true }],
      previousBudgets: [],
      currentTransactions: [],
      previousTransactions: [expense("makan", 1_200_000)],
    });
    expect(makan.carryOver).toBe(0);
  });

  it("rollover budget total memakai total pengeluaran periode lalu", () => {
    const [total] = computeBudgetsWithRollover({
      currentBudgets: [{ category_id: null, amount: 3_000_000, rollover: true }],
      previousBudgets: [{ category_id: null, amount: 3_000_000, rollover: true }],
      currentTransactions: [expense(null, 100_000)],
      previousTransactions: [expense("a", 1_000_000), expense("b", 500_000)],
    });
    expect(total.carryOver).toBe(1_500_000);
    expect(total.effective).toBe(4_500_000);
    expect(total.percent).toBe(2);
  });
});

describe("notifikasi ambang budget", () => {
  it("mendeteksi 80% dan 100%", () => {
    const events = detectThresholdCrossings([
      { categoryId: "a", ratio: 0.5 },
      { categoryId: "b", ratio: 0.82 },
      { categoryId: "c", ratio: 1.2 },
    ]);
    expect(events).toEqual([
      { categoryId: "b", level: 80 },
      { categoryId: "c", level: 100 },
    ]);
  });

  it("kunci notifikasi unik per kategori, level, bulan", () => {
    expect(thresholdNotificationKey("a", 80, "2026-01-01")).toBe("budget:a:80:2026-01");
    expect(thresholdNotificationKey(null, 100, "2026-02-01")).toBe("budget:total:100:2026-02");
  });

  it("kalimat notifikasi ramah", () => {
    expect(thresholdMessage({ name: "Makan", percent: 80 }, 80).title).toContain("80%");
    expect(thresholdMessage({ name: "Makan", percent: 104 }, 100).title).toContain("habis");
  });
});
