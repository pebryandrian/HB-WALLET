import { describe, expect, it } from "vitest";

import { computeBudgetsWithRollover } from "@/lib/finance/budget";
import {
  buildBudgetThresholdNotifications,
  buildDailyReminderNotifications,
  buildRecurringReminderNotifications,
} from "@/lib/notifications/rules";
import {
  DEFAULT_NOTIFICATION_PREFS,
  mergeNotificationPrefsMeta,
  resolveNotificationPrefs,
} from "@/lib/notifications/prefs";
import {
  countUnread,
  formatNotificationTime,
  notificationHref,
  notificationKindLabel,
  sortNotifications,
} from "@/lib/notifications/format";

const progress = computeBudgetsWithRollover({
  currentBudgets: [
    { category_id: null, amount: 1_000_000, rollover: false },
    { category_id: "makan", amount: 500_000, rollover: false },
    { category_id: "hiburan", amount: 200_000, rollover: false },
    { category_id: "belanja", amount: 400_000, rollover: false },
  ],
  previousBudgets: [],
  currentTransactions: [
    { type: "expense", category_id: "makan", amount: 420_000 },
    { type: "expense", category_id: "hiburan", amount: 250_000 },
    { type: "expense", category_id: "belanja", amount: 100_000 },
  ],
  previousTransactions: [],
  nameOf: (id) => (id === null ? "Total" : id),
});

describe("buildBudgetThresholdNotifications", () => {
  it("creates a notification for every budget at 80% or above", () => {
    const items = buildBudgetThresholdNotifications(progress, "2026-12-01");
    const byKey = new Map(items.map((item) => [item.key, item]));

    expect(items).toHaveLength(2);
    expect(byKey.get("budget:makan:80:2026-12")).toMatchObject({
      kind: "budget_threshold",
      title: "Budget makan sudah 84%",
      payload: { href: "/budget", category_id: "makan", level: 80, month: "2026-12-01", percent: 84 },
    });
    expect(byKey.get("budget:hiburan:100:2026-12")).toMatchObject({
      kind: "budget_threshold",
      title: "Budget hiburan sudah habis",
      payload: { level: 100, percent: 125 },
    });
    expect(byKey.has("budget:belanja:80:2026-12")).toBe(false);
  });

  it("returns nothing when no budget crossed a threshold", () => {
    expect(
      buildBudgetThresholdNotifications(
        [
          {
            categoryId: null,
            name: "Total",
            amount: 100_000,
            spent: 10_000,
            effective: 100_000,
            remaining: 90_000,
            ratio: 0.1,
            percent: 10,
            status: "aman",
            rollover: false,
            carryOver: 0,
          },
        ],
        "2026-12-01",
      ),
    ).toEqual([]);
  });
});

describe("buildRecurringReminderNotifications", () => {
  const today = "2026-12-27";

  it("reminds rules within their remind_days_before window, including today", () => {
    const items = buildRecurringReminderNotifications(
      [
        { id: "r-today", name: "Internet", next_run: "2026-12-27", remind_days_before: 1, active: true },
        { id: "r-window", name: "Langganan", next_run: "2026-12-29", remind_days_before: 2, active: true },
      ],
      today,
    );
    expect(items.map((i) => i.key)).toEqual([
      "recurring_due:r-today:2026-12-27",
      "recurring_due:r-window:2026-12-29",
    ]);
    expect(items[0]).toMatchObject({
      kind: "recurring_due",
      title: "Tagihan akan datang: Internet",
      body: "Dijadwalkan 27 Desember 2026.",
      payload: { href: "/berulang", recurring_id: "r-today", next_run: "2026-12-27" },
    });
  });

  it("skips overdue, too-far, and inactive rules", () => {
    const items = buildRecurringReminderNotifications(
      [
        { id: "overdue", name: "Lama", next_run: "2026-12-26", remind_days_before: 1, active: true },
        { id: "far", name: "Nanti", next_run: "2027-01-05", remind_days_before: 1, active: true },
        { id: "paused", name: "Jeda", next_run: "2026-12-27", remind_days_before: 1, active: false },
      ],
      today,
    );
    expect(items).toEqual([]);
  });

  it("clamps the reminder window to 0..30 days", () => {
    const items = buildRecurringReminderNotifications(
      [
        { id: "zero", name: "Hari H", next_run: "2026-12-27", remind_days_before: -5, active: true },
        { id: "huge", name: "Jauh", next_run: "2027-02-01", remind_days_before: 999, active: true },
      ],
      today,
    );
    expect(items.map((i) => i.key)).toEqual(["recurring_due:zero:2026-12-27"]);
  });
});

describe("notification formatting helpers", () => {
  it("uses payload.href only when it is a safe internal path", () => {
    expect(notificationHref("budget_threshold", { href: "/budget?month=2026-12-01" })).toBe(
      "/budget?month=2026-12-01",
    );
    expect(notificationHref("budget_threshold", { href: "https://evil.example" })).toBe("/budget");
    expect(notificationHref("budget_threshold", { href: "//evil.example" })).toBe("/budget");
    expect(notificationHref("recurring_due", null)).toBe("/berulang");
    expect(notificationHref("daily_reminder", null)).toBe("/transaksi/baru");
    expect(notificationHref("lainnya", {})).toBe("/notifikasi");
  });

  it("labels known kinds and falls back for unknown ones", () => {
    expect(notificationKindLabel("budget_threshold")).toBe("Budget");
    expect(notificationKindLabel("recurring_due")).toBe("Tagihan rutin");
    expect(notificationKindLabel("daily_reminder")).toBe("Catat harian");
    expect(notificationKindLabel("lainnya")).toBe("Info");
  });

  it("formats relative times and falls back to a date for older items", () => {
    const now = new Date("2026-12-27T12:00:00.000Z");
    expect(formatNotificationTime("2026-12-27T11:59:40.000Z", now)).toBe("Baru saja");
    expect(formatNotificationTime("2026-12-27T11:45:00.000Z", now)).toBe("15 menit lalu");
    expect(formatNotificationTime("2026-12-27T09:00:00.000Z", now)).toBe("3 jam lalu");
    expect(formatNotificationTime("2026-12-24T12:00:00.000Z", now)).toBe("3 hari lalu");
    expect(formatNotificationTime("2026-12-01T12:00:00.000Z", now)).toContain("2026");
    expect(formatNotificationTime("bukan tanggal", now)).toBe("");
  });

  it("sorts unread first then newest, and counts unread", () => {
    const rows = [
      { id: "read-new", read_at: "2026-12-27T10:00:00Z", created_at: "2026-12-27T09:00:00Z" },
      { id: "unread-old", read_at: null, created_at: "2026-12-25T09:00:00Z" },
      { id: "unread-new", read_at: null, created_at: "2026-12-27T08:00:00Z" },
      { id: "read-old", read_at: "2026-12-26T10:00:00Z", created_at: "2026-12-26T09:00:00Z" },
    ];
    expect(sortNotifications(rows).map((r) => r.id)).toEqual([
      "unread-new",
      "unread-old",
      "read-new",
      "read-old",
    ]);
    expect(countUnread(rows)).toBe(2);
  });
});


describe("buildDailyReminderNotifications", () => {
  const today = "2026-12-28";

  it("creates one reminder per day when enabled and nothing was recorded today", () => {
    const items = buildDailyReminderNotifications({ enabled: true, hasTransactionToday: false, todayISO: today });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "daily_reminder",
      key: "daily_reminder:2026-12-28",
      payload: { href: "/transaksi/baru", date: today },
    });
    expect(items[0].title).toMatch(/catatan hari ini/i);
  });

  it("stays silent when disabled or when a transaction already exists today", () => {
    expect(buildDailyReminderNotifications({ enabled: false, hasTransactionToday: false, todayISO: today })).toEqual([]);
    expect(buildDailyReminderNotifications({ enabled: true, hasTransactionToday: true, todayISO: today })).toEqual([]);
  });
});

describe("notification preferences", () => {
  it("defaults to budget and recurring on and daily off for legacy profiles", () => {
    expect(resolveNotificationPrefs(null)).toEqual(DEFAULT_NOTIFICATION_PREFS);
    expect(resolveNotificationPrefs({})).toEqual({ budget: true, daily: false, recurring: true });
    expect(resolveNotificationPrefs({ themeChosen: true })).toEqual({ budget: true, daily: false, recurring: true });
    expect(resolveNotificationPrefs("rusak")).toEqual({ budget: true, daily: false, recurring: true });
  });

  it("reads stored booleans and ignores non-boolean values", () => {
    expect(resolveNotificationPrefs({ notifPrefs: { budget: false, daily: true, recurring: false } })).toEqual({
      budget: false,
      daily: true,
      recurring: false,
    });
    expect(resolveNotificationPrefs({ notifPrefs: { budget: "no", daily: 1, recurring: 0 } })).toEqual({
      budget: true,
      daily: false,
      recurring: true,
    });
  });

  it("merges prefs into meta without dropping other keys", () => {
    expect(
      mergeNotificationPrefsMeta({ themeChosen: true }, { budget: false, daily: true, recurring: false }),
    ).toEqual({
      themeChosen: true,
      notifPrefs: { budget: false, daily: true, recurring: false },
    });
  });
});
