// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/goals/actions", () => ({
  createGoal: vi.fn(async () => ({ ok: true, message: "ok" })),
  updateGoal: vi.fn(async () => ({ ok: true, message: "ok" })),
  deleteGoal: vi.fn(async () => ({ ok: true, message: "ok" })),
  setGoalArchived: vi.fn(async () => ({ ok: true, message: "ok" })),
  depositGoal: vi.fn(async () => ({ ok: true, message: "ok" })),
}));

const { GoalsManager } = await import("@/components/goals/goals-manager");

const WALLETS = [
  { id: "11111111-1111-4111-8111-111111111111", name: "BCA", archived: false },
  { id: "22222222-2222-4222-8222-222222222222", name: "Tunai", archived: false },
  { id: "33333333-3333-4333-8333-333333333333", name: "Lama", archived: true },
];

function goal(overrides: Record<string, unknown> = {}) {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    name: "Dana darurat",
    target_amount: 5_000_000,
    target_date: null,
    wallet_id: WALLETS[0].id,
    archived: false,
    saved_amount: 1_000_000,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
});

describe("GoalsManager deposit form", () => {
  it("offers active source wallets (excluding the goal wallet) for automatic transfer", () => {
    render(h(GoalsManager, { goals: [goal()], wallets: WALLETS, todayISO: "2026-12-31" }));
    fireEvent.click(screen.getByRole("button", { name: /Tambah setoran/ }));

    const select = screen.getByLabelText("Ambil dari dompet") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      "Tanpa catat transfer",
      "Tunai",
    ]);
    // Default: dompet sumber aktif pertama yang bukan dompet tujuan.
    expect(select.value).toBe(WALLETS[1].id);
    expect(screen.getByText(/transfer ke BCA/)).toBeTruthy();
  });

  it("explains how to link a wallet when the goal has none", () => {
    render(h(GoalsManager, { goals: [goal({ wallet_id: null })], wallets: WALLETS, todayISO: "2026-12-31" }));
    fireEvent.click(screen.getByRole("button", { name: /Tambah setoran/ }));
    expect(screen.queryByLabelText("Ambil dari dompet")).toBeNull();
    expect(screen.getByText(/Tautkan tujuan ini ke dompet/)).toBeTruthy();
  });
});
