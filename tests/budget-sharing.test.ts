import { describe, expect, it } from "vitest";

import { budgetStatusLine } from "@/lib/finance/budget";
import {
  INVITE_CODE_PATTERN,
  buildSharedBudgetModel,
  canEditSharedBudget,
  formatInviteCode,
  inviteExpiryLabel,
  inviteStatusMessage,
  isValidInviteCodeShape,
  normalizeInviteCode,
  ownerDisplayName,
  roleLabel,
  rpcRows,
  sharedBudgetSaveMessage,
} from "@/lib/finance/sharing";
import { budgetInviteCodeSchema } from "@/lib/validation";

describe("invite code helpers", () => {
  it("normalizes spacing, dashes, and lowercase input", () => {
    expect(normalizeInviteCode(" abcd-efgh ")).toBe("ABCDEFGH");
    expect(normalizeInviteCode("a b c d e f g h")).toBe("ABCDEFGH");
    expect(normalizeInviteCode(null)).toBe("");
    expect(normalizeInviteCode(123)).toBe("");
  });

  it("formats as ABCD-EFGH and validates the allowed alphabet", () => {
    expect(formatInviteCode("abcdefgh")).toBe("ABCD-EFGH");
    expect(formatInviteCode("abc")).toBe("ABC");
    expect(INVITE_CODE_PATTERN.test("ABCDEFGH")).toBe(true);
    // I, O, 0, 1 are excluded to avoid misreading.
    expect(isValidInviteCodeShape("ABCDEFGI")).toBe(false);
    expect(isValidInviteCodeShape("ABCDEFG0")).toBe(false);
    expect(isValidInviteCodeShape("ABCDEFGH")).toBe(true);
  });

  it("validates invite codes through Zod including separators", () => {
    expect(budgetInviteCodeSchema.safeParse({ code: "abcd-efgh" }).success).toBe(true);
    const bad = budgetInviteCodeSchema.safeParse({ code: "ABC" });
    expect(bad.success).toBe(false);
    expect(bad.success ? "" : bad.error.issues[0].message).toMatch(/8 karakter/i);
    expect(budgetInviteCodeSchema.safeParse({ code: "ABCDEFG0" }).success).toBe(false);
    expect(budgetInviteCodeSchema.safeParse({ code: "" }).success).toBe(false);
  });

  it("formats expiry labels in days/hours and expired state", () => {
    const now = new Date("2026-12-27T10:00:00Z");
    expect(inviteExpiryLabel("2027-01-03T10:00:00Z", now)).toBe("Berlaku 7 hari lagi");
    expect(inviteExpiryLabel("2026-12-27T15:30:00Z", now)).toBe("Berlaku 6 jam lagi");
    expect(inviteExpiryLabel("2026-12-27T09:00:00Z", now)).toBe("Sudah kedaluwarsa");
    expect(inviteExpiryLabel("bukan tanggal", now)).toBe("");
  });

  it("maps redeem statuses to friendly messages", () => {
    expect(inviteStatusMessage("ok").ok).toBe(true);
    expect(inviteStatusMessage("already_member")).toEqual({
      ok: true,
      message: expect.stringMatching(/sudah menjadi anggota/i),
    });
    for (const status of ["used", "expired", "self", "unauthenticated", "invalid", "something"]) {
      const res = inviteStatusMessage(status);
      expect(res.ok).toBe(false);
      expect(res.message.length).toBeGreaterThan(5);
    }
    expect(inviteStatusMessage("used").message).toMatch(/sudah dipakai/i);
    expect(inviteStatusMessage("expired").message).toMatch(/kedaluwarsa/i);
    expect(inviteStatusMessage("self").message).toMatch(/kode undanganmu sendiri/i);
  });

  it("derives display names and role labels safely", () => {
    expect(ownerDisplayName("  Sari  ")).toBe("Sari");
    expect(ownerDisplayName("")).toBe("Pengguna HB Wallet");
    expect(ownerDisplayName(null)).toBe("Pengguna HB Wallet");
    expect(roleLabel("viewer")).toBe("Hanya lihat");
    expect(roleLabel("editor")).toBe("Bisa mengubah");
    expect(canEditSharedBudget("editor")).toBe(true);
    expect(canEditSharedBudget("viewer")).toBe(false);
  });

  it("maps shared budget RPC statuses to friendly messages", () => {
    expect(sharedBudgetSaveMessage("ok")).toEqual({ ok: true, message: "Batas budget tersimpan." });
    for (const status of ["forbidden", "unauthenticated", "invalid_amount", "invalid_month", "invalid_category", "archived_category", "lainnya"]) {
      const res = sharedBudgetSaveMessage(status);
      expect(res.ok).toBe(false);
      expect(res.message.length).toBeGreaterThan(5);
    }
    expect(sharedBudgetSaveMessage("forbidden").message).toMatch(/bisa mengubah/i);
    expect(sharedBudgetSaveMessage("invalid_amount").message).toMatch(/Rp1\.000/);
    expect(sharedBudgetSaveMessage("archived_category").message).toMatch(/diarsipkan/i);
  });

  it("normalizes RPC responses into row arrays", () => {
    expect(rpcRows([{ a: 1 }, { a: 2 }])).toEqual([{ a: 1 }, { a: 2 }]);
    expect(rpcRows({ a: 1 })).toEqual([{ a: 1 }]);
    expect(rpcRows(null)).toEqual([]);
    expect(rpcRows(undefined)).toEqual([]);
  });
});

describe("shared budget model", () => {
  const CAT_FOOD = "cat-food";
  const CAT_TRANSPORT = "cat-transport";

  function raw(overrides: Record<string, unknown> = {}) {
    return {
      month_start_day: 1,
      month_iso: "2026-12-01",
      budget_rows: [
        { id: "b-total", category_id: null, amount: 3_000_000, rollover: false, month: "2026-12-01" },
        { id: "b-food", category_id: CAT_FOOD, amount: 1_000_000, rollover: true, month: "2026-12-01" },
        { id: "b-food-prev", category_id: CAT_FOOD, amount: 1_000_000, rollover: true, month: "2026-11-01" },
        { id: "b-transport", category_id: CAT_TRANSPORT, amount: 500_000, rollover: false, month: "2026-12-01" },
      ],
      category_rows: [
        { id: CAT_FOOD, name: "Makan", icon: "utensils", type: "expense", archived: false },
        { id: CAT_TRANSPORT, name: "Transport", icon: "bus", type: "expense", archived: false },
      ],
      current_expense_rows: [
        { category_id: CAT_FOOD, amount: 400_000 },
        { category_id: CAT_TRANSPORT, amount: 600_000 },
      ],
      previous_expense_rows: [{ category_id: CAT_FOOD, amount: 800_000 }],
      ...overrides,
    };
  }

  it("computes total and category progress with rollover, sorted by ratio", () => {
    const model = buildSharedBudgetModel(raw(), new Date("2026-12-27T00:00:00Z"));

    expect(model.monthISO).toBe("2026-12-01");
    expect(model.periodLabelText).toBe("Desember 2026");
    expect(model.totalSpent).toBe(1_000_000);

    expect(model.total).toMatchObject({
      id: "b-total",
      name: "Total",
      amount: 3_000_000,
      spent: 1_000_000,
      remaining: 2_000_000,
      status: "aman",
    });
    expect(model.total?.ratio).toBeCloseTo(1 / 3, 5);

    // Food: 200k carry-over from November (1.000.000 - 800.000) → effective 1.2jt.
    const food = model.categoryItems.find((i) => i.categoryId === CAT_FOOD);
    expect(food).toMatchObject({
      id: "b-food",
      name: "Makan",
      amount: 1_000_000,
      carryOver: 200_000,
      effective: 1_200_000,
      spent: 400_000,
      remaining: 800_000,
      status: "aman",
    });

    // Transport is over budget → sorted first.
    const transport = model.categoryItems[0];
    expect(transport.categoryId).toBe(CAT_TRANSPORT);
    expect(transport).toMatchObject({
      name: "Transport",
      spent: 600_000,
      effective: 500_000,
      remaining: -100_000,
      status: "lewat",
    });
    expect(transport.ratio).toBeCloseTo(1.2, 5);
    expect(model.categoryItems[1].categoryId).toBe(CAT_FOOD);
  });

  it("accepts numeric strings from Postgres jsonb and handles an empty owner", () => {
    const model = buildSharedBudgetModel(
      raw({
        month_start_day: "25",
        budget_rows: [
          { id: "b-total", category_id: null, amount: "2000000", rollover: false, month: "2026-12-01" },
        ],
        current_expense_rows: [{ category_id: null, amount: "500000" }],
      }),
      new Date("2026-12-27T00:00:00Z"),
    );
    expect(model.total).toMatchObject({ amount: 2_000_000, spent: 500_000, remaining: 1_500_000 });
    expect(model.categoryItems).toEqual([]);
    expect(model.periodRangeText).toBe("25 Nov s/d 24 Des");

    const empty = buildSharedBudgetModel(
      { month_iso: null, month_start_day: 1, budget_rows: [], category_rows: [] },
      new Date("2026-12-27T00:00:00Z"),
    );
    expect(empty.total).toBeNull();
    expect(empty.categoryItems).toEqual([]);
    expect(empty.totalSpent).toBe(0);
    // Falls back to the current period when the RPC omits month_iso.
    expect(empty.monthISO).toBe("2026-12-01");
  });

  it("formats status lines consistently with the owner's budget page", () => {
    expect(budgetStatusLine(250_000, 0.5)).toBe("Sisa Rp250.000");
    expect(budgetStatusLine(50_000, 0.85)).toBe("Hampir habis · sisa Rp50.000");
    expect(budgetStatusLine(-10_000, 1.1)).toMatch(/^Lewat Rp10\.000$/);
  });
});
