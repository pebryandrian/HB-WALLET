// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { buildBucketBudgetTemplate, buildBucketTotalBudget } from "@/lib/finance/budget-template";
import { DEFAULT_BUCKET_RATIOS } from "@/lib/finance/buckets";

const applyBucketBudgetTemplate = vi.fn<(...args: unknown[]) => Promise<{ ok: boolean; message: string }>>(
  async () => ({ ok: true, message: "3 budget kategori dibuat." }),
);
vi.mock("@/lib/budgets/actions", () => ({
  applyBucketBudgetTemplate: (prev: unknown, formData: FormData) => applyBucketBudgetTemplate(prev, formData),
}));

const { BucketTemplatePreview } = await import("@/components/budget/bucket-template-preview");

const CATS = [
  { id: "makan", name: "Makan", bucket: "need" as const },
  { id: "transport", name: "Transport", bucket: "need" as const },
  { id: "hiburan", name: "Hiburan", bucket: "want" as const },
  { id: "lain", name: "Lainnya", bucket: null },
];

function planFor(income: number, existing: string[] = []) {
  return buildBucketBudgetTemplate({
    income,
    ratios: DEFAULT_BUCKET_RATIOS,
    categories: CATS,
    existingCategoryIds: existing,
  });
}

afterEach(() => {
  cleanup();
  applyBucketBudgetTemplate.mockClear();
});

describe("BucketTemplatePreview", () => {
  it("shows the breakdown and total only after the preview is opened", () => {
    render(
      h(BucketTemplatePreview, {
        monthISO: "2026-06-01",
        plan: planFor(8_000_000),
        totalAmount: buildBucketTotalBudget(8_000_000, DEFAULT_BUCKET_RATIOS),
        hasTotal: false,
        ratios: DEFAULT_BUCKET_RATIOS,
        disabledHint: null,
      }),
    );

    // Preview is closed by default: the apply button is there, details are not.
    expect(screen.queryByText("Pratinjau budget yang akan dibuat")).toBeNull();
    const toggle = screen.getByRole("button", { name: /Lihat pratinjau/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(toggle);
    expect(screen.getByText("Pratinjau budget yang akan dibuat")).toBeTruthy();
    // need 50% × 8jt = 4jt split across 2 = 2jt each; want 30% = 2,4jt; total = 6,4jt.
    expect(screen.getAllByText("Rp2.000.000")).toHaveLength(2);
    expect(screen.getByText("Rp2.400.000")).toBeTruthy();
    expect(screen.getAllByText("Rp6.400.000").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Belum punya kelompok \(tidak dibuat\): Lainnya/)).toBeTruthy();

    const apply = screen.getByRole("button", { name: /Terapkan template 50\/30\/20/ });
    expect((apply as HTMLButtonElement).disabled).toBe(false);
  });

  it("disables applying with a hint when there is no income yet", () => {
    render(
      h(BucketTemplatePreview, {
        monthISO: "2026-06-01",
        plan: planFor(0),
        totalAmount: 0,
        hasTotal: false,
        ratios: DEFAULT_BUCKET_RATIOS,
        disabledHint: "Catat pemasukan di periode ini dulu supaya template bisa dihitung.",
      }),
    );
    const apply = screen.getByRole("button", { name: /Terapkan template 50\/30\/20/ });
    expect((apply as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Catat pemasukan di periode ini dulu/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Lihat pratinjau/ }));
    expect(screen.getByText(/Nominal per kategori di bawah Rp1\.000/)).toBeTruthy();
  });

  it("mentions skipped existing budgets and keeps the existing total untouched", () => {
    render(
      h(BucketTemplatePreview, {
        monthISO: "2026-06-01",
        plan: planFor(8_000_000, ["makan"]),
        totalAmount: 0,
        hasTotal: true,
        ratios: DEFAULT_BUCKET_RATIOS,
        disabledHint: null,
        initialOpen: true,
      }),
    );
    expect(screen.getByText(/Dilewati karena sudah punya budget: Makan/)).toBeTruthy();
    expect(screen.getByText(/Budget total periode ini sudah ada/)).toBeTruthy();
    // Existing category Makan is not part of the new entries; Transport takes the whole need bucket.
    expect(screen.getAllByText("Rp4.000.000").length).toBeGreaterThanOrEqual(1);
  });
});
