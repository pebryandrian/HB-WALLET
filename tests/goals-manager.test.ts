// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/goals/actions", () => ({
  createGoal: vi.fn(async () => ({ ok: true, message: "ok" })),
  updateGoal: vi.fn(async () => ({ ok: true, message: "ok" })),
  deleteGoal: vi.fn(async () => ({ ok: true, message: "ok" })),
  setGoalArchived: vi.fn(async () => ({ ok: true, message: "ok" })),
  depositGoal: vi.fn(async () => ({ ok: true, message: "ok" })),
  runGoalAutoSaveNow: vi.fn(async () => ({ ok: true, message: "1 setoran otomatis dicatat." })),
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

    // Pemilih dompet berupa bottom-sheet, bukan <select> bawaan.
    expect(document.querySelector("select")).toBeNull();
    const trigger = screen.getByLabelText("Ambil dari dompet");
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger.textContent).toContain("Tunai");
    // Default: dompet sumber aktif pertama yang bukan dompet tujuan.
    expect(document.querySelector('input[type="hidden"][name="source_wallet_id"]')).toHaveProperty(
      "value",
      WALLETS[1].id,
    );

    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Ambil dari dompet" });
    const options = within(dialog)
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-pressed") !== null);
    expect(options.map((b) => b.textContent)).toEqual([
      expect.stringContaining("Tanpa catat transfer"),
      expect.stringContaining("Tunai"),
    ]);
    expect(within(dialog).queryByText("BCA")).toBeNull();
    expect(within(dialog).queryByText("Lama")).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: /Tanpa catat transfer/ }));
    expect(document.querySelector('input[type="hidden"][name="source_wallet_id"]')).toHaveProperty("value", "");
    expect(screen.getByText(/transfer ke BCA/)).toBeTruthy();
  });

  it("explains how to link a wallet when the goal has none", () => {
    render(h(GoalsManager, { goals: [goal({ wallet_id: null })], wallets: WALLETS, todayISO: "2026-12-31" }));
    fireEvent.click(screen.getByRole("button", { name: /Tambah setoran/ }));
    expect(screen.queryByLabelText("Ambil dari dompet")).toBeNull();
    expect(screen.getByText(/Tautkan tujuan ini ke dompet/)).toBeTruthy();
  });
});

describe("GoalsManager auto-save", () => {
  it("shows auto-save settings in the goal form and card", () => {
    render(
      h(GoalsManager, {
        goals: [
          goal({
            auto_save_amount: 500_000,
            auto_save_day: 10,
            auto_save_wallet_id: WALLETS[1].id,
            auto_save_last_month: "2026-12-01",
          }),
        ],
        wallets: WALLETS,
        todayISO: "2026-12-31",
      }),
    );
    expect(screen.getByText(/Auto-save/)).toBeTruthy();
    expect(screen.getByText(/tiap tgl 10/)).toBeTruthy();
    expect(screen.getByText(/dari Tunai/)).toBeTruthy();
    expect(screen.getByText(/sudah diproses bulan ini/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Proses setoran otomatis" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "+ Tambah tujuan tabungan" }));
    const form = document.querySelector("form") as HTMLFormElement;
    expect(form.querySelector('input[name="auto_save_amount"]')).toBeTruthy();
    expect(form.querySelector('input[name="auto_save_day"]')).toBeTruthy();
    expect(form.querySelector('input[name="auto_save_wallet_id"]')).toBeTruthy();
  });

  it("runs due auto-saves from the summary action", async () => {
    const actions = await import("@/lib/goals/actions");
    render(
      h(GoalsManager, {
        goals: [goal({ auto_save_amount: 250_000, auto_save_day: 1 })],
        wallets: WALLETS,
        todayISO: "2026-12-31",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Proses setoran otomatis" }));
    expect(await screen.findByText("1 setoran otomatis dicatat.")).toBeTruthy();
    expect(actions.runGoalAutoSaveNow).toHaveBeenCalledTimes(1);
  });

  it("hides auto-save fields and shows a migration note when 0016 is unavailable", () => {
    render(
      h(GoalsManager, {
        goals: [goal()],
        wallets: WALLETS,
        todayISO: "2026-12-31",
        autoSaveAvailable: false,
      }),
    );
    expect(screen.getByText(/Terapkan migrasi 0016/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "+ Tambah tujuan tabungan" }));
    expect(document.querySelector('input[name="auto_save_amount"]')).toBeNull();
  });
});
