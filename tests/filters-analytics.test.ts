import { describe, expect, it } from "vitest";

import {
  activeFilterCount,
  filterTransactions,
  isFilterActive,
  type FilterableTransaction,
} from "@/lib/finance/filters";
import {
  groupTransactionsByDate,
  breakdownByCategory,
  compareSummaries,
  dailySeries,
  percentChange,
  summarize,
} from "@/lib/finance/analytics";
import { parseISODate } from "@/lib/finance/period";

const txns: FilterableTransaction[] = [
  { type: "income", amount: 5_000_000, date: "2026-05-01", category_id: "cat-gaji", description: "Gaji Mei", note: "payroll" },
  { type: "expense", amount: 25_000, date: "2026-05-01", category_id: "cat-makan", description: "Makan siang", note: null },
  { type: "expense", amount: 150_000, date: "2026-05-03", category_id: "cat-makan", description: "Makan malam keluarga", note: "resto" },
  { type: "expense", amount: 40_000, date: "2026-04-29", category_id: "cat-transport", description: "Ojek online", note: null },
  { type: "transfer", amount: 100_000, date: "2026-05-03", category_id: null, description: "Pindah dompet", note: null },
];

describe("filterTransactions", () => {
  it("filters by inclusive date range", () => {
    const result = filterTransactions(txns, { from: "2026-05-01", to: "2026-05-01" });
    expect(result).toHaveLength(2);
    const may = filterTransactions(txns, { from: "2026-05-01", to: "2026-05-31" });
    expect(may).toHaveLength(4);
  });

  it("filters by type", () => {
    expect(filterTransactions(txns, { type: "income" })).toHaveLength(1);
    expect(filterTransactions(txns, { type: "expense" })).toHaveLength(3);
    expect(filterTransactions(txns, { type: "all" })).toHaveLength(5);
  });

  it("filters by category", () => {
    expect(filterTransactions(txns, { categoryIds: ["cat-makan"] })).toHaveLength(2);
    expect(filterTransactions(txns, { categoryIds: ["cat-makan", "cat-gaji"] })).toHaveLength(3);
  });

  it("filters by min and max amount", () => {
    expect(filterTransactions(txns, { minAmount: 40_000, maxAmount: 150_000 })).toHaveLength(3);
    expect(filterTransactions(txns, { minAmount: 1_000_000 })).toHaveLength(1);
    expect(filterTransactions(txns, { maxAmount: 25_000 })).toHaveLength(1);
  });

  it("searches description and note case-insensitively", () => {
    expect(filterTransactions(txns, { search: "MAKAN" })).toHaveLength(2);
    expect(filterTransactions(txns, { search: "payroll" })).toHaveLength(1);
    expect(filterTransactions(txns, { search: "tidak ada" })).toHaveLength(0);
  });

  it("combines filters with AND", () => {
    const result = filterTransactions(txns, {
      from: "2026-05-01",
      to: "2026-05-31",
      type: "expense",
      categoryIds: ["cat-makan"],
      minAmount: 50_000,
      search: "malam",
    });
    expect(result).toHaveLength(1);
    expect(result[0].amount).toBe(150_000);
  });

  it("reports active filter state and count", () => {
    expect(isFilterActive({})).toBe(false);
    expect(isFilterActive({ type: "all" })).toBe(false);
    expect(isFilterActive({ search: "  " })).toBe(false);
    expect(activeFilterCount({ from: "2026-05-01", type: "expense", search: "makan" })).toBe(3);
  });
});

describe("analytics", () => {
  it("summarizes income, expense, net, count, average, and largest", () => {
    const s = summarize(txns);
    expect(s.income).toBe(5_000_000);
    expect(s.expense).toBe(215_000);
    expect(s.net).toBe(4_785_000);
    expect(s.count).toBe(4);
    expect(s.average).toBe(Math.round(5_215_000 / 4));
    expect(s.largest).toBe(5_000_000);
  });

  it("breaks down expenses by category sorted descending", () => {
    const result = breakdownByCategory(
      txns,
      [
        { id: "cat-makan", name: "Makan & Minum", icon: "utensils" },
        { id: "cat-transport", name: "Transport", icon: "bike" },
      ],
      "expense",
    );
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ categoryId: "cat-makan", name: "Makan & Minum", amount: 175_000, count: 2 });
    expect(result[0].percent).toBe(81.4);
    expect(result[1]).toMatchObject({ categoryId: "cat-transport", amount: 40_000, percent: 18.6 });
  });

  it("labels missing categories as Tanpa kategori", () => {
    const result = breakdownByCategory(
      [{ type: "expense", amount: 10_000, date: "2026-05-01", category_id: "unknown" }],
      [],
    );
    expect(result[0].name).toBe("Tanpa kategori");
  });

  it("builds a daily series across the whole inclusive range", () => {
    const series = dailySeries(txns, parseISODate("2026-05-01"), parseISODate("2026-05-03"));
    expect(series.map((b) => b.dateISO)).toEqual(["2026-05-01", "2026-05-02", "2026-05-03"]);
    expect(series[0]).toMatchObject({ income: 5_000_000, expense: 25_000 });
    expect(series[1]).toMatchObject({ income: 0, expense: 0 });
    expect(series[2]).toMatchObject({ expense: 150_000 });
  });

  it("computes percent changes safely", () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(0, 0)).toBe(0);
    expect(percentChange(50, 0)).toBeNull();
  });

  it("compares two summaries", () => {
    const current = summarize([{ type: "expense", amount: 150_000, date: "2026-05-01", category_id: "a" }]);
    const previous = summarize([{ type: "expense", amount: 100_000, date: "2026-04-01", category_id: "a" }]);
    const c = compareSummaries(current, previous);
    expect(c.expenseDelta).toBe(50_000);
    expect(c.expenseChangePct).toBe(50);
    expect(c.incomeChangePct).toBe(0);
  });

  it("groups transactions by date with daily net", () => {
    const groups = groupTransactionsByDate(txns);
    expect(groups.map((g) => g.date)).toEqual(["2026-05-01", "2026-05-03", "2026-04-29"]);
    expect(groups[0].net).toBe(4_975_000);
    // Transfers do not change the daily net (only income and expense do).
    expect(groups[1].net).toBe(-150_000);
    expect(groups[2].net).toBe(-40_000);
  });
});
