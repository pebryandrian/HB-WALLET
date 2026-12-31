import { beforeEach, describe, expect, it } from "vitest";

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import { autoSaveGoalsDue, isMissingAutoSaveColumn } from "@/lib/goals/auto-save";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER = "99999999-9999-4999-8999-999999999999";
const GOAL_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GOAL_OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const WALLET_ID = "22222222-2222-4222-8222-222222222222";
const WALLET_SOURCE = "33333333-3333-4333-8333-333333333333";
const WALLET_ARCHIVED = "44444444-4444-4444-8444-444444444444";

function baseTables(goalOverrides: Row = {}, extraGoals: Row[] = []): Record<string, Row[]> {
  return {
    wallets: [
      { id: WALLET_ID, user_id: USER_ID, name: "Dana darurat", archived: false },
      { id: WALLET_SOURCE, user_id: USER_ID, name: "BCA", archived: false },
      { id: WALLET_ARCHIVED, user_id: USER_ID, name: "Lama", archived: true },
    ],
    transactions: [],
    goals: [
      {
        id: GOAL_ID,
        user_id: USER_ID,
        name: "Dana darurat",
        target_amount: 5_000_000,
        saved_amount: 1_000_000,
        wallet_id: WALLET_ID,
        archived: false,
        auto_save_amount: 500_000,
        auto_save_day: 5,
        auto_save_wallet_id: null,
        auto_save_last_month: null,
        ...goalOverrides,
      },
      ...extraGoals,
    ],
  };
}

function setup(tables: Record<string, Row[]> = baseTables(), options: Parameters<typeof createFakeSupabase>[1] = {}) {
  return createFakeSupabase(tables, options);
}

beforeEach(() => {
  // each test builds its own fake instance
});

describe("isMissingAutoSaveColumn", () => {
  it("matches only the Postgres undefined-column error for auto_save fields", () => {
    expect(isMissingAutoSaveColumn({ code: "42703", message: 'column "auto_save_amount" does not exist' })).toBe(true);
    expect(isMissingAutoSaveColumn({ code: "42703", message: 'column "saved_amount" does not exist' })).toBe(false);
    expect(isMissingAutoSaveColumn({ code: "23505", message: "duplicate key auto_save" })).toBe(false);
    expect(isMissingAutoSaveColumn(null)).toBe(false);
  });
});

describe("autoSaveGoalsDue", () => {
  it("waits until the chosen day, runs once per month, and runs again next month", async () => {
    const fake = setup();
    const supabase = fake.supabase as never;

    const early = await autoSaveGoalsDue(supabase, USER_ID, "2027-01-04");
    expect(early).toEqual({ applied: 0, unavailable: false, failed: 0 });
    expect(fake.tables.goals[0].saved_amount).toBe(1_000_000);
    expect(fake.tables.goals[0].auto_save_last_month).toBeNull();

    const due = await autoSaveGoalsDue(supabase, USER_ID, "2027-01-05");
    expect(due).toEqual({ applied: 1, unavailable: false, failed: 0 });
    expect(fake.tables.goals[0].saved_amount).toBe(1_500_000);
    expect(fake.tables.goals[0].auto_save_last_month).toBe("2027-01-01");
    expect(fake.tables.transactions).toHaveLength(0);

    const again = await autoSaveGoalsDue(supabase, USER_ID, "2027-01-20");
    expect(again.applied).toBe(0);
    expect(fake.tables.goals[0].saved_amount).toBe(1_500_000);

    const nextMonth = await autoSaveGoalsDue(supabase, USER_ID, "2027-02-05");
    expect(nextMonth.applied).toBe(1);
    expect(fake.tables.goals[0].saved_amount).toBe(2_000_000);
    expect(fake.tables.goals[0].auto_save_last_month).toBe("2027-02-01");
  });

  it("records a transfer from the source wallet and caps the amount at the remaining target", async () => {
    const fake = setup(
      baseTables({
        saved_amount: 4_500_000,
        auto_save_amount: 1_000_000,
        auto_save_day: 1,
        auto_save_wallet_id: WALLET_SOURCE,
      }),
    );
    const res = await autoSaveGoalsDue(fake.supabase as never, USER_ID, "2027-01-01");
    expect(res).toEqual({ applied: 1, unavailable: false, failed: 0 });
    expect(fake.tables.goals[0].saved_amount).toBe(5_000_000);
    expect(fake.tables.goals[0].auto_save_last_month).toBe("2027-01-01");
    expect(fake.tables.transactions).toHaveLength(1);
    expect(fake.tables.transactions[0]).toMatchObject({
      user_id: USER_ID,
      type: "transfer",
      wallet_id: WALLET_SOURCE,
      to_wallet_id: WALLET_ID,
      category_id: null,
      amount: 500_000,
      description: "Setoran otomatis tujuan: Dana darurat",
      date: "2027-01-01",
    });
  });

  it("ignores archived goals, inactive auto-save, reached targets, and other users", async () => {
    const fake = setup(
      baseTables(
        {},
        [
          {
            id: GOAL_OTHER,
            user_id: OTHER_USER,
            name: "Lain",
            target_amount: 5_000_000,
            saved_amount: 0,
            wallet_id: WALLET_ID,
            archived: false,
            auto_save_amount: 500_000,
            auto_save_day: 1,
            auto_save_wallet_id: null,
            auto_save_last_month: null,
          },
          {
            id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            user_id: USER_ID,
            name: "Arsip",
            target_amount: 5_000_000,
            saved_amount: 0,
            wallet_id: WALLET_ID,
            archived: true,
            auto_save_amount: 500_000,
            auto_save_day: 1,
            auto_save_wallet_id: null,
            auto_save_last_month: null,
          },
          {
            id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            user_id: USER_ID,
            name: "Nonaktif",
            target_amount: 5_000_000,
            saved_amount: 0,
            wallet_id: WALLET_ID,
            archived: false,
            auto_save_amount: 0,
            auto_save_day: 1,
            auto_save_wallet_id: null,
            auto_save_last_month: null,
          },
          {
            id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
            user_id: USER_ID,
            name: "Tercapai",
            target_amount: 5_000_000,
            saved_amount: 5_000_000,
            wallet_id: WALLET_ID,
            archived: false,
            auto_save_amount: 500_000,
            auto_save_day: 1,
            auto_save_wallet_id: null,
            auto_save_last_month: null,
          },
        ],
      ),
    );
    fake.tables.goals[0].auto_save_amount = 0;
    const res = await autoSaveGoalsDue(fake.supabase as never, USER_ID, "2027-01-05");
    expect(res).toEqual({ applied: 0, unavailable: false, failed: 0 });
    expect(fake.tables.transactions).toHaveLength(0);
    expect(fake.tables.goals.every((g) => g.saved_amount === (g.id === "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" ? 5_000_000 : 0) || g.id === GOAL_ID)).toBe(true);
    const other = fake.tables.goals.find((g) => g.id === GOAL_OTHER)!;
    expect(other.saved_amount).toBe(0);
    expect(other.auto_save_last_month).toBeNull();
  });

  it("skips transfer-style auto-save when the source wallet is archived, missing, or same as the goal wallet", async () => {
    for (const source of [WALLET_ARCHIVED, "99999999-9999-4999-8999-999999999998", WALLET_ID]) {
      const fake = setup(
        baseTables({
          auto_save_day: 1,
          auto_save_wallet_id: source,
        }),
      );
      const res = await autoSaveGoalsDue(fake.supabase as never, USER_ID, "2027-01-05");
      expect(res).toEqual({ applied: 0, unavailable: false, failed: 0 });
      expect(fake.tables.goals[0].saved_amount).toBe(1_000_000);
      expect(fake.tables.goals[0].auto_save_last_month).toBeNull();
      expect(fake.tables.transactions).toHaveLength(0);
    }
  });

  it("rolls back the transfer when updating the goal fails", async () => {
    const fake = setup(
      baseTables({
        auto_save_day: 1,
        auto_save_wallet_id: WALLET_SOURCE,
      }),
      { errors: [{ table: "goals", op: "update", code: "XX000", message: "boom" }] },
    );
    const res = await autoSaveGoalsDue(fake.supabase as never, USER_ID, "2027-01-05");
    expect(res).toEqual({ applied: 0, unavailable: false, failed: 1 });
    expect(fake.tables.goals[0].saved_amount).toBe(1_000_000);
    expect(fake.tables.transactions).toHaveLength(0);
  });

  it("reports unavailable when migration 0016 (or 0009) is not applied", async () => {
    const fake = setup();
    const originalFrom = (fake.supabase as { from: (table: string) => unknown }).from;
    (fake.supabase as { from: (table: string) => unknown }).from = (table: string) => {
      const builder = originalFrom(table) as Record<string, unknown>;
      if (table !== "goals") return builder;
      const select = builder.select as (cols?: string) => unknown;
      builder.select = (cols?: string) => {
        if (cols?.includes("auto_save_amount")) {
          return {
            eq: () => ({
              eq: () => Promise.resolve({
                data: null,
                error: { code: "42703", message: 'column "auto_save_amount" does not exist' },
              }),
            }),
          };
        }
        return select(cols);
      };
      return builder;
    };
    const res = await autoSaveGoalsDue(fake.supabase as never, USER_ID, "2027-01-05");
    expect(res).toEqual({ applied: 0, unavailable: true, failed: 0 });
  });
});
