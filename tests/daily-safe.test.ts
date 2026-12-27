import { describe, expect, it } from "vitest";

import { dailySafeSentence, dailySafeToSpend } from "@/lib/finance/daily-safe";
import {
  dayOfPeriod,
  daysBetweenInclusive,
  daysLeftIn,
  fiscalPeriodForMonth,
  fiscalPeriodOf,
  parseISODate,
  periodLabel,
  toISODate,
} from "@/lib/finance/period";

const jan1 = parseISODate("2026-01-01");

describe("fiscalPeriodOf - gajian tanggal 1 (bulan kalender)", () => {
  it("Januari penuh", () => {
    const p = fiscalPeriodOf(parseISODate("2026-01-15"), 1);
    expect(toISODate(p.start)).toBe("2026-01-01");
    expect(toISODate(p.end)).toBe("2026-01-31");
    expect(periodLabel(p.monthStart)).toBe("Januari 2026");
  });

  it("Februari kabisat berakhir 29", () => {
    expect(toISODate(fiscalPeriodOf(parseISODate("2028-02-10"), 1).end)).toBe("2028-02-29");
  });

  it("Desember 31 hari", () => {
    const p = fiscalPeriodOf(parseISODate("2026-12-31"), 1);
    expect(toISODate(p.start)).toBe("2026-12-01");
    expect(toISODate(p.end)).toBe("2026-12-31");
  });
});

describe("fiscalPeriodOf - gajian tanggal 25", () => {
  it("15 Jan 2026 masih di label Januari", () => {
    const p = fiscalPeriodOf(parseISODate("2026-01-15"), 25);
    expect(p.monthISO).toBe("2026-01-01");
    expect(toISODate(p.start)).toBe("2025-12-25");
    expect(toISODate(p.end)).toBe("2026-01-24");
  });

  it("25 Jan 2026 memulai label Februari", () => {
    const p = fiscalPeriodOf(parseISODate("2026-01-25"), 25);
    expect(toISODate(p.start)).toBe("2026-01-25");
    expect(toISODate(p.end)).toBe("2026-02-24");
    expect(dayOfPeriod(parseISODate("2026-01-25"), p)).toBe(1);
  });

  it("tanggal gajian dijepit ke 1..28", () => {
    // 31 → 28: label Juni = 28 Mei s/d 27 Jun
    expect(toISODate(fiscalPeriodOf(parseISODate("2026-06-15"), 31).start)).toBe("2026-05-28");
    // 0 → 1: bulan kalender Juni
    expect(toISODate(fiscalPeriodOf(parseISODate("2026-06-15"), 0).start)).toBe("2026-06-01");
  });

  it("fiscalPeriodForMonth sejalan dengan budgets.month", () => {
    const p = fiscalPeriodForMonth(jan1, 25);
    expect(toISODate(p.start)).toBe("2025-12-25");
    expect(toISODate(p.end)).toBe("2026-01-24");
  });
});

describe("daysLeftIn & daysBetweenInclusive", () => {
  const period = { start: parseISODate("2026-01-01"), end: parseISODate("2026-01-31") };

  it("menghitung termasuk hari ini, minimal 1", () => {
    expect(daysLeftIn(parseISODate("2026-01-25"), period)).toBe(7);
    expect(daysLeftIn(parseISODate("2026-01-31"), period)).toBe(1);
    expect(daysLeftIn(parseISODate("2026-02-05"), period)).toBe(1);
  });

  it("aman terhadap DST", () => {
    expect(daysBetweenInclusive(parseISODate("2026-03-01"), parseISODate("2026-04-01"))).toBe(32);
  });
});

describe("dailySafeToSpend", () => {
  it("sisa budget dibagi sisa hari, dibulatkan ke bawah", () => {
    const r = dailySafeToSpend({
      now: parseISODate("2026-01-01"),
      monthStartDay: 1,
      totalBudget: 3_000_000,
      spentThisPeriod: 900_000,
    });
    expect(r.hasBudget).toBe(true);
    expect(r.daysLeft).toBe(31);
    expect(r.remaining).toBe(2_100_000);
    expect(r.amount).toBe(67_700);
  });

  it("tanpa budget - kalimat bantu", () => {
    const r = dailySafeToSpend({
      now: parseISODate("2026-01-10"),
      monthStartDay: 1,
      totalBudget: null,
      spentThisPeriod: 100_000,
    });
    expect(r.hasBudget).toBe(false);
    expect(dailySafeSentence(r)).toMatch(/atur budget/i);
  });

  it("over budget - angka negatif, kalimat menenangkan", () => {
    const r = dailySafeToSpend({
      now: parseISODate("2026-01-10"),
      monthStartDay: 1,
      totalBudget: 1_000_000,
      spentThisPeriod: 1_200_000,
    });
    expect(r.amount).toBe(-200_000);
    expect(dailySafeSentence(r)).toContain("lewat");
  });

  it("menghormati tanggal gajian", () => {
    const r = dailySafeToSpend({
      now: parseISODate("2026-01-25"),
      monthStartDay: 25,
      totalBudget: 3_100_000,
      spentThisPeriod: 0,
    });
    expect(r.daysLeft).toBe(31);
    expect(r.amount).toBe(100_000);
  });

  it("hari terakhir - sisa 1 hari", () => {
    const r = dailySafeToSpend({
      now: parseISODate("2026-01-31"),
      monthStartDay: 1,
      totalBudget: 100_000,
      spentThisPeriod: 0,
    });
    expect(r.daysLeft).toBe(1);
    expect(dailySafeSentence(r)).toContain("Aman dipakai hari ini");
  });

  it("sisa kecil tetap bilangan bulat ratusan", () => {
    // 20 Jan: sisa 12 hari, sisa budget 450 → 37,5 → dibulatkan ke bawah ke 0
    const r = dailySafeToSpend({
      now: parseISODate("2026-01-20"),
      monthStartDay: 1,
      totalBudget: 1_000_000,
      spentThisPeriod: 999_550,
    });
    expect(r.amount % 100).toBe(0);
    expect(r.amount).toBe(0);
  });
});
