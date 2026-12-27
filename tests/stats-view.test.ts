import { describe, expect, it } from "vitest";

import {
  reconcilePendingView,
  sameStatsView,
  shiftStatsView,
  statsViewDirection,
  type StatsView,
} from "@/lib/finance/stats-view";

const monthly = (anchorISO: string): StatsView => ({ period: "monthly", anchorISO });

describe("shiftStatsView", () => {
  it("moves monthly views to the neighbouring fiscal periods", () => {
    const october = monthly("2026-10-15");
    const november = shiftStatsView(october, 1, 1);
    expect(november.anchorISO).toBe("2026-11-01");
    expect(shiftStatsView(november, -1, 1).anchorISO).toBe("2026-10-01");
  });

  it("moves daily and weekly views by their own steps", () => {
    expect(shiftStatsView({ period: "daily", anchorISO: "2026-05-15" }, 1, 1)).toEqual({
      period: "daily",
      anchorISO: "2026-05-16",
    });
    expect(shiftStatsView({ period: "weekly", anchorISO: "2026-05-15" }, -1, 1)).toEqual({
      period: "weekly",
      anchorISO: "2026-05-08",
    });
  });

  it("respects a payday that is not the 1st", () => {
    const may = monthly("2026-05-15");
    // Payday 25: next period starts 25 May, previous period starts 25 Mar.
    expect(shiftStatsView(may, 1, 25).anchorISO).toBe("2026-05-25");
    expect(shiftStatsView(may, -1, 25).anchorISO).toBe("2026-03-25");
  });
});

describe("statsViewDirection", () => {
  it("returns 1 for a newer window and -1 for an older one", () => {
    expect(statsViewDirection(monthly("2026-10-15"), monthly("2026-11-01"), 1)).toBe(1);
    expect(statsViewDirection(monthly("2026-10-15"), monthly("2026-09-01"), 1)).toBe(-1);
  });

  it("returns 0 for the same window or another period", () => {
    expect(statsViewDirection(monthly("2026-10-01"), monthly("2026-10-20"), 1)).toBe(0);
    expect(
      statsViewDirection(
        { period: "monthly", anchorISO: "2026-10-15" },
        { period: "weekly", anchorISO: "2026-10-15" },
        1,
      ),
    ).toBe(0);
  });

  it("treats any anchor date inside the same monthly window as equal", () => {
    // 1 Oct and 20 Oct both resolve to the October window.
    expect(
      statsViewDirection(
        { period: "monthly", anchorISO: "2026-10-01" },
        { period: "monthly", anchorISO: "2026-10-20" },
        1,
      ),
    ).toBe(0);
  });
});

describe("reconcilePendingView", () => {
  const jan = monthly("2026-01-01");
  const nov = monthly("2026-11-01");
  const dec = monthly("2026-12-01");

  it("drops pending when the server renders the requested window", () => {
    expect(reconcilePendingView(jan, dec, dec, 1)).toBeNull();
  });

  it("keeps waiting while no matching response has arrived", () => {
    expect(reconcilePendingView(jan, dec, jan, 1)).toBe(dec);
  });

  it("keeps the newest target when an intermediate queued window commits", () => {
    // User clicked next twice from January: November commits first, December is next.
    expect(reconcilePendingView(jan, dec, nov, 1)).toBe(dec);
    // Then December commits → confirmed.
    expect(reconcilePendingView(nov, dec, dec, 1)).toBeNull();
  });

  it("keeps the newest target for rapid backward clicks too", () => {
    const base = monthly("2026-06-01");
    const pending = monthly("2026-04-01");
    expect(reconcilePendingView(base, pending, monthly("2026-05-01"), 1)).toBe(pending);
  });

  it("drops pending when the server moves outside the requested path (browser Back)", () => {
    // Base March, user clicked next to April, then navigated back to February.
    expect(
      reconcilePendingView(monthly("2026-03-01"), monthly("2026-04-01"), monthly("2026-02-01"), 1),
    ).toBeNull();
  });

  it("drops pending when the period changed", () => {
    expect(
      reconcilePendingView(jan, dec, { period: "weekly", anchorISO: "2026-01-01" }, 1),
    ).toBeNull();
  });

  it("returns null when there is nothing pending", () => {
    expect(reconcilePendingView(jan, null, dec, 1)).toBeNull();
  });
});

describe("sameStatsView", () => {
  it("compares both period and anchor", () => {
    expect(sameStatsView(monthly("2026-10-01"), monthly("2026-10-01"))).toBe(true);
    expect(sameStatsView(monthly("2026-10-01"), monthly("2026-10-02"))).toBe(false);
  });
});
