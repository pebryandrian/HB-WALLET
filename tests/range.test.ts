import { describe, expect, it } from "vitest";

import { parseISODate, toISODate } from "@/lib/finance/period";
import { formatDateID, statsWindow, transactionPresetRange } from "@/lib/finance/range";

describe("transactionPresetRange", () => {
  const now = parseISODate("2026-05-15");

  it("today is a single day", () => {
    expect(transactionPresetRange("today", now, 1)).toEqual({ from: "2026-05-15", to: "2026-05-15" });
  });

  it("7d includes today and the six previous days", () => {
    expect(transactionPresetRange("7d", now, 1)).toEqual({ from: "2026-05-09", to: "2026-05-15" });
  });

  it("30d includes today and 29 previous days", () => {
    expect(transactionPresetRange("30d", now, 1)).toEqual({ from: "2026-04-16", to: "2026-05-15" });
  });

  it("month follows the fiscal month_start_day", () => {
    // Payday 25: May 15 belongs to the period 25 Apr – 24 May.
    expect(transactionPresetRange("month", now, 25)).toEqual({ from: "2026-04-25", to: "2026-05-24" });
  });

  it("all has no bounds", () => {
    expect(transactionPresetRange("all", now, 1)).toEqual({});
  });
});

describe("statsWindow", () => {
  it("daily window compares with the previous day", () => {
    const w = statsWindow("daily", "2026-05-15", 1);
    expect(toISODate(w.from)).toBe("2026-05-15");
    expect(toISODate(w.previousFrom)).toBe("2026-05-14");
    expect(w.prevAnchor).toBe("2026-05-14");
    expect(w.nextAnchor).toBe("2026-05-16");
    expect(w.label).toBe("15 Mei 2026");
  });

  it("weekly window is seven days ending at anchor", () => {
    const w = statsWindow("weekly", "2026-05-15", 1);
    expect(toISODate(w.from)).toBe("2026-05-09");
    expect(toISODate(w.to)).toBe("2026-05-15");
    expect(toISODate(w.previousFrom)).toBe("2026-05-02");
    expect(toISODate(w.previousTo)).toBe("2026-05-08");
    expect(w.label).toBe("9 Mei – 15 Mei");
  });

  it("monthly window follows the fiscal period and its navigation anchors", () => {
    const w = statsWindow("monthly", "2026-05-15", 25);
    expect(toISODate(w.from)).toBe("2026-04-25");
    expect(toISODate(w.to)).toBe("2026-05-24");
    expect(toISODate(w.previousFrom)).toBe("2026-03-25");
    expect(toISODate(w.previousTo)).toBe("2026-04-24");
    expect(w.label).toBe("Mei 2026");
    // nextAnchor goes to the next month's period, prevAnchor to the previous one.
    expect(toISODate(statsWindow("monthly", w.nextAnchor, 25).from)).toBe("2026-05-25");
    expect(toISODate(statsWindow("monthly", w.prevAnchor, 25).from)).toBe("2026-03-25");
  });

  it("formats Indonesian dates without timezone drift", () => {
    expect(formatDateID("2026-01-01")).toBe("1 Januari 2026");
  });
});
