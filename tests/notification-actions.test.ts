import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER = "99999999-9999-4999-8999-999999999999";
const NOTIF_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const NOTIF_FOREIGN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CAT_MAKAN = "55555555-5555-4555-8555-555555555555";

const state = vi.hoisted(() => ({ current: null as null | { userId: string | null; supabase: unknown } }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import { generateNotifications } from "@/lib/notifications/generate";
import {
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
  refreshNotifications,
} from "@/lib/notifications/actions";
import { getNotifications, getUnreadNotificationCount } from "@/lib/data/notifications";

function baseTables(): Record<string, Row[]> {
  return {
    profiles: [{ id: USER_ID, month_start_day: 1 }],
    categories: [
      { id: CAT_MAKAN, user_id: USER_ID, name: "Makan" },
    ],
    budgets: [
      { id: "b1", user_id: USER_ID, category_id: CAT_MAKAN, month: "2026-12-01", amount: 500_000, rollover: false },
    ],
    transactions: [
      { id: "t1", user_id: USER_ID, type: "expense", category_id: CAT_MAKAN, amount: 450_000, date: "2026-12-10", deleted_at: null },
    ],
    recurring_rules: [
      { id: "r1", user_id: USER_ID, name: "Internet", next_run: "2026-12-29", remind_days_before: 2, active: true },
    ],
    notifications: [
      { id: NOTIF_ID, user_id: USER_ID, kind: "budget_threshold", key: `budget:${CAT_MAKAN}:80:2026-12`, title: "Lama", body: null, payload: {}, read_at: null, created_at: "2026-12-20T00:00:00.000Z" },
      { id: NOTIF_FOREIGN, user_id: OTHER_USER, kind: "budget_threshold", key: `budget:${CAT_MAKAN}:80:2026-12`, title: "Orang lain", body: null, payload: {}, read_at: null, created_at: "2026-12-20T00:00:00.000Z" },
    ],
  };
}

function setup(tables: Record<string, Row[]> = baseTables()) {
  const fake = createFakeSupabase(tables);
  state.current = { userId: USER_ID, supabase: fake.supabase };
  return fake;
}

beforeEach(() => {
  state.current = null;
});

describe("generateNotifications", () => {
  it("creates the missing budget threshold and recurring reminder notifications", async () => {
    const tables = baseTables();
    // Drop the pre-existing row so both candidates from this period are inserted.
    tables.notifications = tables.notifications.slice(0, 0);
    const fake = setup(tables);

    const result = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-27T10:00:00.000Z"));
    expect(result.created).toBe(2);
    const keys = fake.tables.notifications.map((n) => n.key).sort();
    expect(keys).toEqual([`budget:${CAT_MAKAN}:80:2026-12`, "recurring_due:r1:2026-12-29"]);
    const budget = fake.tables.notifications.find((n) => n.kind === "budget_threshold")!;
    expect(budget).toMatchObject({ user_id: USER_ID, read_at: null });
    expect(budget.payload).toMatchObject({ href: "/budget", category_id: CAT_MAKAN, level: 80 });
  });

  it("is idempotent: existing keys are skipped and no duplicates are inserted", async () => {
    const fake = setup(baseTables());
    const result = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-27T10:00:00.000Z"));
    // The budget key already exists; only the recurring reminder is new.
    expect(result.created).toBe(1);
    expect(fake.tables.notifications.filter((n) => n.user_id === USER_ID)).toHaveLength(2);

    const again = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-27T10:00:00.000Z"));
    expect(again.created).toBe(0);
    expect(fake.tables.notifications.filter((n) => n.user_id === USER_ID)).toHaveLength(2);
  });

  it("creates nothing when no budget crossed a threshold and no rule is due", async () => {
    const tables = baseTables();
    tables.transactions = [];
    tables.recurring_rules = [];
    tables.notifications = [];
    const fake = setup(tables);
    const result = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-27T10:00:00.000Z"));
    expect(result.created).toBe(0);
    expect(fake.tables.notifications).toHaveLength(0);
  });

  it("only considers the caller's own rows", async () => {
    const tables = baseTables();
    tables.transactions = [
      { id: "t1", user_id: OTHER_USER, type: "expense", category_id: CAT_MAKAN, amount: 999_999, date: "2026-12-10", deleted_at: null },
      { id: "t2", user_id: USER_ID, type: "expense", category_id: CAT_MAKAN, amount: 10_000, date: "2026-12-10", deleted_at: null },
    ];
    tables.recurring_rules = [
      { id: "r1", user_id: OTHER_USER, name: "Orang lain", next_run: "2026-12-29", remind_days_before: 2, active: true },
    ];
    tables.notifications = [];
    const fake = setup(tables);
    const result = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-27T10:00:00.000Z"));
    expect(result.created).toBe(0);
    expect(fake.tables.notifications).toHaveLength(0);
  });

  it("creates the daily reminder only when the cron asks and the account enabled it", async () => {
    const tables = baseTables();
    tables.profiles = [{ id: USER_ID, month_start_day: 1, meta: { notifPrefs: { budget: true, daily: true } } }];
    tables.notifications = [];
    tables.transactions = [];
    tables.recurring_rules = [];
    const fake = setup(tables);

    // Default call (transaction / notification page refresh) must not create it.
    const manual = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-28T08:00:00.000Z"));
    expect(manual.created).toBe(0);

    const cron = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-28T08:00:00.000Z"), {
      dailyReminder: true,
    });
    expect(cron.created).toBe(1);
    const daily = fake.tables.notifications.find((n) => n.kind === "daily_reminder")!;
    expect(daily).toMatchObject({
      key: "daily_reminder:2026-12-28",
      payload: { href: "/transaksi/baru", date: "2026-12-28" },
    });

    // Running the cron again the same day is idempotent.
    const again = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-28T09:00:00.000Z"), {
      dailyReminder: true,
    });
    expect(again.created).toBe(0);
  });

  it("skips the daily reminder when a transaction already exists today, or when the pref is off", async () => {
    const tables = baseTables();
    tables.profiles = [{ id: USER_ID, month_start_day: 1, meta: { notifPrefs: { budget: true, daily: true } } }];
    tables.notifications = [];
    tables.recurring_rules = [];
    tables.transactions = [
      { id: "t1", user_id: USER_ID, type: "expense", category_id: CAT_MAKAN, amount: 10_000, date: "2026-12-28", deleted_at: null },
    ];
    const fake = setup(tables);
    const res = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-28T08:00:00.000Z"), {
      dailyReminder: true,
    });
    expect(res.created).toBe(0);
    expect(fake.tables.notifications.filter((n) => n.kind === "daily_reminder")).toHaveLength(0);

    // Daily off (default for legacy profiles): cron still creates nothing daily.
    const legacy = baseTables();
    legacy.notifications = [];
    legacy.recurring_rules = [];
    legacy.transactions = [];
    const fakeLegacy = setup(legacy);
    const off = await generateNotifications(fakeLegacy.supabase as never, USER_ID, new Date("2026-12-28T08:00:00.000Z"), {
      dailyReminder: true,
    });
    expect(off.created).toBe(0);
    expect(fakeLegacy.tables.notifications.filter((n) => n.kind === "daily_reminder")).toHaveLength(0);
  });

  it("uses an explicit todayISO (WIB date from the cron) for the daily reminder key and check", async () => {
    const tables = baseTables();
    tables.profiles = [{ id: USER_ID, month_start_day: 1, meta: { notifPrefs: { budget: true, daily: true } } }];
    tables.notifications = [];
    tables.transactions = [];
    tables.recurring_rules = [];
    const fake = setup(tables);
    // Server now is still 27 Dec in UTC, but the cron passes the WIB date 28 Dec.
    const res = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-27T22:00:00.000Z"), {
      dailyReminder: true,
      todayISO: "2026-12-28",
    });
    expect(res.created).toBe(1);
    expect(fake.tables.notifications.find((n) => n.kind === "daily_reminder")?.key).toBe("daily_reminder:2026-12-28");

    // A transaction dated 2026-12-28 (the WIB date) suppresses the reminder.
    const tables2 = baseTables();
    tables2.profiles = [{ id: USER_ID, month_start_day: 1, meta: { notifPrefs: { budget: true, daily: true } } }];
    tables2.notifications = [];
    tables2.recurring_rules = [];
    tables2.transactions = [
      { id: "t1", user_id: USER_ID, type: "expense", category_id: CAT_MAKAN, amount: 10_000, date: "2026-12-28", deleted_at: null },
    ];
    const fake2 = setup(tables2);
    const res2 = await generateNotifications(fake2.supabase as never, USER_ID, new Date("2026-12-27T22:00:00.000Z"), {
      dailyReminder: true,
      todayISO: "2026-12-28",
    });
    expect(res2.created).toBe(0);
  });

  it("skips recurring reminders when the account turned the recurring pref off", async () => {
    const tables = baseTables();
    tables.profiles = [{ id: USER_ID, month_start_day: 1, meta: { notifPrefs: { budget: true, daily: false, recurring: false } } }];
    tables.notifications = [];
    const fake = setup(tables);
    const res = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-27T10:00:00.000Z"));
    expect(res.created).toBe(1);
    expect(fake.tables.notifications.map((n) => n.kind)).toEqual(["budget_threshold"]);
  });

  it("skips budget warnings when the account turned the budget pref off, but keeps recurring reminders", async () => {
    const tables = baseTables();
    tables.profiles = [{ id: USER_ID, month_start_day: 1, meta: { notifPrefs: { budget: false, daily: false } } }];
    tables.notifications = [];
    const fake = setup(tables);
    const res = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-27T10:00:00.000Z"));
    expect(res.created).toBe(1);
    expect(fake.tables.notifications.map((n) => n.kind)).toEqual(["recurring_due"]);
  });

  it("creates debt due reminders unless the account turned the debt pref off", async () => {
    const debt = {
      id: "debt1",
      user_id: USER_ID,
      kind: "debt",
      counterparty: "Budi",
      amount: 150_000,
      due_date: "2026-12-29",
      settled_at: null,
      note: null,
      created_at: "2026-12-01T00:00:00.000Z",
    };
    const tables = baseTables();
    tables.notifications = [];
    tables.budgets = [];
    tables.transactions = [];
    tables.recurring_rules = [];
    tables.debts = [debt];
    const fake = setup(tables);
    const res = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-27T10:00:00.000Z"));
    expect(res.created).toBe(1);
    expect(fake.tables.notifications[0]).toMatchObject({
      kind: "debt_due",
      key: "debt_due:debt1:2026-12-29",
      payload: { href: "/utang", debt_id: "debt1", kind: "debt", due_date: "2026-12-29", days: 2 },
    });

    // Idempoten: putaran kedua tidak membuat notifikasi baru.
    const again = await generateNotifications(fake.supabase as never, USER_ID, new Date("2026-12-27T11:00:00.000Z"));
    expect(again.created).toBe(0);

    const tables2 = baseTables();
    tables2.profiles = [
      {
        id: USER_ID,
        month_start_day: 1,
        meta: { notifPrefs: { budget: false, daily: false, recurring: false, debt: false } },
      },
    ];
    tables2.notifications = [];
    tables2.budgets = [];
    tables2.transactions = [];
    tables2.recurring_rules = [];
    tables2.debts = [debt];
    const fake2 = setup(tables2);
    const off = await generateNotifications(fake2.supabase as never, USER_ID, new Date("2026-12-27T10:00:00.000Z"));
    expect(off.created).toBe(0);
    expect(fake2.tables.notifications).toHaveLength(0);
  });
});

describe("notification actions", () => {
  it("marks one owned notification as read", async () => {
    const fake = setup();
    const res = await markNotificationRead(NOTIF_ID);
    expect(res?.ok).toBe(true);
    expect(fake.tables.notifications.find((n) => n.id === NOTIF_ID)?.read_at).toEqual(expect.any(String));
  });

  it("rejects malformed ids and does not touch another user's notification", async () => {
    const fake = setup();
    expect((await markNotificationRead("not-a-uuid"))?.ok).toBe(false);
    expect((await markNotificationRead(NOTIF_FOREIGN))?.ok).toBe(true);
    expect(fake.tables.notifications.find((n) => n.id === NOTIF_FOREIGN)?.read_at).toBeNull();
    expect((await deleteNotification(NOTIF_FOREIGN))?.ok).toBe(false);
    expect(fake.tables.notifications.find((n) => n.id === NOTIF_FOREIGN)).toBeDefined();
  });

  it("markAllNotificationsRead marks every unread row of the caller only", async () => {
    const fake = setup();
    const res = await markAllNotificationsRead();
    expect(res?.ok).toBe(true);
    expect(fake.tables.notifications.find((n) => n.id === NOTIF_ID)?.read_at).toEqual(expect.any(String));
    expect(fake.tables.notifications.find((n) => n.id === NOTIF_FOREIGN)?.read_at).toBeNull();
  });

  it("deletes an owned notification", async () => {
    const fake = setup();
    const res = await deleteNotification(NOTIF_ID);
    expect(res?.ok).toBe(true);
    expect(fake.tables.notifications.find((n) => n.id === NOTIF_ID)).toBeUndefined();
  });

  it("requires a session", async () => {
    const fake = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await markNotificationRead(NOTIF_ID))?.ok).toBe(false);
    expect((await markAllNotificationsRead())?.ok).toBe(false);
    expect((await deleteNotification(NOTIF_ID))?.ok).toBe(false);
    expect((await refreshNotifications())?.ok).toBe(false);
  });

  it("refreshNotifications reports how many notifications were created", async () => {
    const tables = baseTables();
    tables.notifications = [];
    const fake = setup(tables);
    // Kunci waktu supaya pengingat tagihan rutin (next_run 2026-12-29) tetap
    // masuk jendela pengingat apa pun tanggal sistem saat tes dijalankan.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));
    try {
      const res = await refreshNotifications();
      expect(res?.ok).toBe(true);
      expect(res?.message).toContain("2 notifikasi baru");
      expect(fake.tables.notifications).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("notification loaders", () => {
  it("returns only the caller's notifications sorted unread first", async () => {
    const tables = baseTables();
    tables.notifications.push({
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      user_id: USER_ID,
      kind: "recurring_due",
      key: "k2",
      title: "Baru",
      body: null,
      payload: {},
      read_at: "2026-12-26T00:00:00.000Z",
      created_at: "2026-12-26T00:00:00.000Z",
    });
    const fake = setup(tables);
    const data = await getNotifications(fake.supabase as never, USER_ID);
    expect(data.items.map((n) => n.id)).toEqual([NOTIF_ID, "cccccccc-cccc-4ccc-8ccc-cccccccccccc"]);
    expect(data.unreadCount).toBe(1);
  });

  it("counts only unread notifications of the caller", async () => {
    const fake = setup();
    const count = await getUnreadNotificationCount(fake.supabase as never, USER_ID);
    expect(count).toBe(1);
  });
});
