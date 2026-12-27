import { describe, expect, it } from "vitest";

import {
  WEEKDAYS_ID_SHORT,
  monthCalendar,
  monthOfISODate,
  monthTitleID,
  shiftCalendarMonth,
} from "@/lib/finance/calendar";

describe("monthCalendar", () => {
  it("starts every week on Monday", () => {
    expect(WEEKDAYS_ID_SHORT[0]).toBe("Sen");
    expect(WEEKDAYS_ID_SHORT[6]).toBe("Min");
  });

  it("lays out December 2026 (1 Dec is Tuesday) with one leading blank", () => {
    const cells = monthCalendar(2026, 11);
    expect(cells[0]).toBeNull();
    expect(cells[1]).toEqual({ iso: "2026-12-01", day: 1 });
    expect(cells[2]).toEqual({ iso: "2026-12-02", day: 2 });
    expect(cells.filter(Boolean)).toHaveLength(31);
    expect(cells.length % 7).toBe(0);
  });

  it("handles a month that starts on Monday without leading blanks", () => {
    // 1 June 2026 is a Monday.
    const cells = monthCalendar(2026, 5);
    expect(cells[0]).toEqual({ iso: "2026-06-01", day: 1 });
  });

  it("handles February in a leap year and a non-leap year", () => {
    expect(monthCalendar(2024, 1).filter(Boolean)).toHaveLength(29);
    expect(monthCalendar(2026, 1).filter(Boolean)).toHaveLength(28);
  });

  it("covers dates at the end of the month correctly", () => {
    const days = monthCalendar(2026, 11).filter(Boolean);
    expect(days[days.length - 1]).toEqual({ iso: "2026-12-31", day: 31 });
  });
});

describe("calendar helpers", () => {
  it("derives the month from an ISO date", () => {
    expect(monthOfISODate("2026-12-27")).toEqual({ year: 2026, month: 11 });
  });

  it("formats the month title in Indonesian", () => {
    expect(monthTitleID(2026, 11)).toBe("Desember 2026");
    expect(monthTitleID(2027, 0)).toBe("Januari 2027");
  });

  it("shifts months across year boundaries", () => {
    expect(shiftCalendarMonth({ year: 2027, month: 0 }, -1)).toEqual({ year: 2026, month: 11 });
    expect(shiftCalendarMonth({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 });
  });
});
