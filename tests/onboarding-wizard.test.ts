// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/wallets/actions", () => ({ createWallet: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/onboarding/actions", () => ({ completeOnboarding: vi.fn(async () => undefined) }));
vi.mock("@/lib/onboarding/budget-actions", () => ({
  applyOnboardingBudget: vi.fn(async () => ({ ok: true, message: "ok" })),
}));
vi.mock("@/lib/budgets/actions", () => ({ applyBucketBudgetTemplate: vi.fn() }));

const { OnboardingWizard } = await import("@/components/onboarding/onboarding-wizard");
const { DEFAULT_BUCKET_RATIOS } = await import("@/lib/finance/buckets");

const CATEGORIES = [
  { id: "makan", name: "Makan", bucket: "need" as const },
  { id: "transport", name: "Transport", bucket: "need" as const },
  { id: "hiburan", name: "Hiburan", bucket: "want" as const },
  { id: "lain", name: "Lainnya", bucket: null },
];

afterEach(() => {
  cleanup();
});

describe("OnboardingWizard — step budget", () => {
  it("shows a live 50/30/20 preview per category as income is entered", () => {
    render(
      h(OnboardingWizard, {
        categoryCount: 4,
        startStep: 2,
        bucketsAvailable: true,
        categories: CATEGORIES,
        ratios: DEFAULT_BUCKET_RATIOS,
      }),
    );

    expect(screen.queryByText("Pratinjau budget dari 50/30/20")).toBeNull();

    fireEvent.change(screen.getByLabelText("Pemasukan bulanan"), { target: { value: "8000000" } });

    expect(screen.getByText("Pratinjau budget dari 50/30/20")).toBeTruthy();
    // need 50% = 4jt / 2 = 2jt; want 30% = 2,4jt; total = 80% = 6,4jt.
    expect(screen.getAllByText("Rp2.000.000")).toHaveLength(2);
    expect(screen.getByText("Rp2.400.000")).toBeTruthy();
    expect(screen.getAllByText("Rp6.400.000").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Belum punya kelompok \(tidak dibuat\): Lainnya/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Buat budget dari 50/30/20" })).toBeTruthy();
    // Total budget is computed automatically, manual field is hidden.
    expect(screen.queryByLabelText("Budget total")).toBeNull();
  });

  it("falls back to a manual total budget when the template is unchecked", () => {
    render(
      h(OnboardingWizard, {
        categoryCount: 4,
        startStep: 2,
        bucketsAvailable: true,
        categories: CATEGORIES,
        ratios: DEFAULT_BUCKET_RATIOS,
      }),
    );

    fireEvent.change(screen.getByLabelText("Pemasukan bulanan"), { target: { value: "8000000" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Isi otomatis dengan template/ }));

    expect(screen.queryByText("Pratinjau budget dari 50/30/20")).toBeNull();
    expect(screen.getByLabelText("Budget total")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Simpan budget" })).toBeTruthy();
  });

  it("explains migration 0014 and stays on manual budget when buckets are unavailable", () => {
    render(
      h(OnboardingWizard, {
        categoryCount: 4,
        startStep: 2,
        bucketsAvailable: false,
        categories: CATEGORIES.map((c) => ({ ...c, bucket: null })),
        ratios: DEFAULT_BUCKET_RATIOS,
      }),
    );

    expect(screen.getByText(/Template 50\/30\/20 belum aktif/)).toBeTruthy();
    expect(screen.getByLabelText("Budget total")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Pemasukan bulanan"), { target: { value: "8000000" } });
    expect(screen.queryByText("Pratinjau budget dari 50/30/20")).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /Isi otomatis/ })).toBeNull();
  });
});
