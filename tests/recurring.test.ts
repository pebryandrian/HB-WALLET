import { describe, expect, it } from "vitest";

import {
  FREQUENCY_LABEL,
  isDue,
  nextRunDate,
  nextRunLabel,
  scheduleSummary,
} from "@/lib/finance/recurring";

describe("nextRunDate", () => {
  it("daily moves one day forward", () => {
    expect(nextRunDate("2026-12-31", "daily")).toBe("2027-01-01");
  });

  it("weekly moves seven days forward", () => {
    expect(nextRunDate("2026-12-27", "weekly")).toBe("2027-01-03");
  });

  it("monthly keeps the same day", () => {
    expect(nextRunDate("2026-12-25", "monthly")).toBe("2027-01-25");
  });

  it("monthly clamps to the end of a shorter month", () => {
    expect(nextRunDate("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(nextRunDate("2024-01-31", "monthly")).toBe("2024-02-29");
    expect(nextRunDate("2026-03-31", "monthly")).toBe("2026-04-30");
  });

  it("monthly moves from December into January of the next year", () => {
    expect(nextRunDate("2026-12-31", "monthly")).toBe("2027-01-31");
  });
});

describe("nextRunLabel", () => {
  const today = "2026-12-27";

  it("labels today, tomorrow and future dates", () => {
    expect(nextRunLabel("2026-12-27", today)).toBe("Hari ini");
    expect(nextRunLabel("2026-12-28", today)).toBe("Besok");
    expect(nextRunLabel("2026-12-30", today)).toBe("3 hari lagi");
  });

  it("labels overdue dates", () => {
    expect(nextRunLabel("2026-12-26", today)).toBe("Terlambat 1 hari");
    expect(nextRunLabel("2026-12-20", today)).toBe("Terlambat 7 hari");
  });
});

describe("isDue & scheduleSummary", () => {
  it("detects due rules (today or earlier)", () => {
    expect(isDue("2026-12-27", "2026-12-27")).toBe(true);
    expect(isDue("2026-12-26", "2026-12-27")).toBe(true);
    expect(isDue("2026-12-28", "2026-12-27")).toBe(false);
  });

  it("has Indonesian labels and a readable summary", () => {
    expect(FREQUENCY_LABEL.monthly).toBe("Bulanan");
    expect(scheduleSummary("2027-01-25", "monthly")).toBe(
      "setiap bulan · berikutnya 25 Januari 2027",
    );
  });
});
