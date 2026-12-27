import { describe, expect, it } from "vitest";

import {
  goalDaysLeft,
  goalDeadlineLabel,
  goalMonthlySuggestion,
  goalPercent,
  goalRatio,
  goalRemaining,
  goalStatus,
} from "@/lib/finance/goals";
import {
  debtDueLabel,
  debtStatus,
  summarizeDebts,
  type DebtLike,
} from "@/lib/finance/debts";

describe("goal progress helpers", () => {
  const goal = { target_amount: 5_000_000, saved_amount: 2_500_000, target_date: "2027-03-27" };

  it("computes ratio, percent, remaining, and status", () => {
    expect(goalRatio(goal)).toBe(0.5);
    expect(goalPercent(goal)).toBe(50);
    expect(goalRemaining(goal)).toBe(2_500_000);
    expect(goalStatus(goal)).toBe("belum");

    expect(goalStatus({ ...goal, saved_amount: 4_200_000 })).toBe("hampir");
    expect(goalStatus({ ...goal, saved_amount: 5_000_000 })).toBe("tercapai");
  });

  it("clamps progress at 100% and handles deposits above target", () => {
    expect(goalRatio({ target_amount: 100_000, saved_amount: 150_000 })).toBe(1);
    expect(goalPercent({ target_amount: 100_000, saved_amount: 150_000 })).toBe(100);
    expect(goalRemaining({ target_amount: 100_000, saved_amount: 150_000 })).toBe(0);
    expect(goalRatio({ target_amount: 0, saved_amount: 0 })).toBe(0);
  });

  it("counts days left and formats deadline labels", () => {
    expect(goalDaysLeft("2027-01-01", "2026-12-27")).toBe(5);
    expect(goalDaysLeft(null, "2026-12-27")).toBeNull();
    expect(goalDeadlineLabel("2026-12-27", "2026-12-27")).toBe("Jatuh tempo hari ini");
    expect(goalDeadlineLabel("2027-01-01", "2026-12-27")).toBe("5 hari lagi");
    expect(goalDeadlineLabel("2027-03-27", "2026-12-27")).toBe("± 3 bulan lagi");
    expect(goalDeadlineLabel("2026-12-25", "2026-12-27")).toBe("Lewat 2 hari");
    expect(goalDeadlineLabel(null, "2026-12-27")).toBeNull();
  });

  it("suggests a monthly saving amount until the deadline", () => {
    expect(goalMonthlySuggestion(goal, "2026-12-27")).toBeGreaterThan(0);
    // 4 days away → 1 month bucket → entire remaining amount.
    expect(
      goalMonthlySuggestion({ target_amount: 400_000, saved_amount: 100_000, target_date: "2026-12-31" }, "2026-12-27"),
    ).toBe(300_000);
    // No deadline or past deadline → no suggestion.
    expect(goalMonthlySuggestion({ ...goal, target_date: null }, "2026-12-27")).toBeNull();
    expect(goalMonthlySuggestion({ ...goal, target_date: "2026-12-01" }, "2026-12-27")).toBeNull();
    // Already reached → 0 per month.
    expect(
      goalMonthlySuggestion({ target_amount: 100_000, saved_amount: 100_000, target_date: "2027-06-01" }, "2026-12-27"),
    ).toBe(0);
  });
});

describe("debt helpers", () => {
  const debt = (overrides: Partial<DebtLike> = {}): DebtLike => ({
    kind: "debt",
    amount: 100_000,
    due_date: null,
    settled_at: null,
    ...overrides,
  });

  it("classifies settled, overdue, and open debts", () => {
    const today = "2026-12-27";
    expect(debtStatus(debt({ settled_at: "2026-12-01T00:00:00Z" }), today)).toBe("lunas");
    expect(debtStatus(debt({ due_date: "2026-12-26" }), today)).toBe("jatuh_tempo");
    expect(debtStatus(debt({ due_date: "2026-12-27" }), today)).toBe("belum");
    expect(debtStatus(debt(), today)).toBe("belum");
  });

  it("formats due-date labels", () => {
    const today = "2026-12-27";
    expect(debtDueLabel(null, today, false)).toBe("Tanpa tenggat");
    expect(debtDueLabel("2026-12-30", today, false)).toBe("Jatuh tempo 3 hari lagi");
    expect(debtDueLabel("2026-12-27", today, false)).toBe("Jatuh tempo hari ini");
    expect(debtDueLabel("2026-12-20", today, false)).toBe("Terlambat 7 hari");
    expect(debtDueLabel("2026-12-20", today, true)).toBe("Sudah lunas");
  });

  it("summarizes open debt and receivable totals, ignoring settled ones", () => {
    const summary = summarizeDebts([
      debt({ amount: 100_000 }),
      debt({ kind: "receivable", amount: 250_000 }),
      debt({ amount: 999_000, settled_at: "2026-12-01T00:00:00Z" }),
    ]);
    expect(summary).toEqual({
      debtOpen: 100_000,
      receivableOpen: 250_000,
      settledCount: 1,
      openCount: 2,
    });
    expect(summarizeDebts([])).toEqual({ debtOpen: 0, receivableOpen: 0, settledCount: 0, openCount: 0 });
  });
});
