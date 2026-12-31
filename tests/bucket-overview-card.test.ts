// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/budgets/actions", () => ({
  saveBucketRule: vi.fn(async () => ({ ok: true, message: "Porsi 50/30/20 disimpan." })),
}));

const { BucketOverviewCard } = await import("@/components/budget/bucket-overview");
const { computeBucketOverview, DEFAULT_BUCKET_RATIOS } = await import("@/lib/finance/buckets");

function overviewFor(income: number) {
  return computeBucketOverview({
    income,
    ratios: DEFAULT_BUCKET_RATIOS,
    categoryBucket: new Map<string, "need" | "want" | "saving">([
      ["makan", "need"],
      ["hiburan", "want"],
    ]),
    transactions: [
      { type: "expense", category_id: "makan", amount: 2_000_000 },
      { type: "expense", category_id: "hiburan", amount: 3_000_000 },
      { type: "expense", category_id: "lain", amount: 250_000 },
    ],
  });
}

afterEach(() => {
  cleanup();
});

describe("BucketOverviewCard", () => {
  it("menampilkan porsi, target, terpakai, status, dan pengeluaran belum dikelompokkan", () => {
    render(
      h(BucketOverviewCard, {
        overview: overviewFor(8_000_000),
        ratios: DEFAULT_BUCKET_RATIOS,
        bucketsAvailable: true,
      }),
    );

    expect(screen.getByText("Aturan 50/30/20")).toBeTruthy();
    expect(screen.getByText("Kebutuhan 50% · Keinginan 30% · Tabungan 20%")).toBeTruthy();
    expect(screen.getByText(/Dari pemasukan/)).toBeTruthy();
    expect(screen.getByText("Rp8.000.000")).toBeTruthy();
    expect(screen.getByText("Kebutuhan")).toBeTruthy();
    expect(screen.getByText("Keinginan")).toBeTruthy();
    expect(screen.getByText("Tabungan")).toBeTruthy();
    // Target kebutuhan 50% × 8jt = 4jt, terpakai 2jt → sisa 2jt.
    const needRow = screen.getByText("Kebutuhan").closest("li");
    expect(needRow?.textContent).toContain("Rp2.000.000");
    expect(needRow?.textContent).toContain("Rp4.000.000");
    expect(screen.getAllByRole("progressbar")).toHaveLength(3);
    expect(screen.getByText(/Belum dikelompokkan/).textContent).toContain("Rp250.000");
  });

  it("menampilkan pesan bila belum ada pemasukan dan bukan error", () => {
    render(
      h(BucketOverviewCard, {
        overview: overviewFor(0),
        ratios: DEFAULT_BUCKET_RATIOS,
        bucketsAvailable: true,
      }),
    );
    expect(screen.getByText(/Catat pemasukan di periode ini/)).toBeTruthy();
    expect(screen.queryByText(/Fitur 50\/30\/20 belum aktif/)).toBeNull();
  });

  it("membuka form ubah porsi dengan nilai awal porsi aktif", () => {
    render(
      h(BucketOverviewCard, {
        overview: overviewFor(8_000_000),
        ratios: DEFAULT_BUCKET_RATIOS,
        bucketsAvailable: true,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Ubah porsi/ }));
    expect((screen.getByLabelText("Kebutuhan") as HTMLInputElement).value).toBe("50");
    expect((screen.getByLabelText("Keinginan") as HTMLInputElement).value).toBe("30");
    expect((screen.getByLabelText("Tabungan") as HTMLInputElement).value).toBe("20");
    expect(screen.getByRole("button", { name: /Simpan porsi/ })).toBeTruthy();
  });

  it("menampilkan petunjuk migrasi 0014 saat bucket belum tersedia", () => {
    render(
      h(BucketOverviewCard, {
        overview: overviewFor(8_000_000),
        ratios: DEFAULT_BUCKET_RATIOS,
        bucketsAvailable: false,
      }),
    );
    expect(screen.getByText(/Terapkan migrasi 0014/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Ubah porsi/ })).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});
