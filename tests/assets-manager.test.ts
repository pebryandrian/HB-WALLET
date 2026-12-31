// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/assets/actions", () => ({
  createAsset: vi.fn(async () => ({ ok: true, message: "ok" })),
  updateAsset: vi.fn(async () => ({ ok: true, message: "ok" })),
  deleteAsset: vi.fn(async () => ({ ok: true, message: "ok" })),
  setAssetArchived: vi.fn(async () => ({ ok: true, message: "ok" })),
}));

const { AssetsManager } = await import("@/components/assets/assets-manager");
const { computeNetWorth, summarizeAssets } = await import("@/lib/finance/assets");

const BASE_ASSETS = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Rumah",
    kind: "property" as const,
    value: 500_000_000,
    note: "Rumah tinggal",
    archived: false,
    created_at: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Motor lama",
    kind: "vehicle" as const,
    value: 8_000_000,
    note: null,
    archived: true,
    created_at: "2026-11-01T00:00:00.000Z",
  },
];

function makeData(assetsAvailable = true) {
  const assets = assetsAvailable ? BASE_ASSETS : [];
  const summary = summarizeAssets(assets);
  return {
    assets,
    assetsAvailable,
    assetSummary: summary,
    netWorth: computeNetWorth({
      walletTotal: 4_000_000,
      assetsTotal: summary.total,
      receivableOpen: 2_000_000,
      debtOpen: 100_000_000,
    }),
  };
}

afterEach(() => {
  cleanup();
});

describe("AssetsManager", () => {
  it("menampilkan kekayaan bersih, rincian, dan daftar aset aktif/arsip", () => {
    render(h(AssetsManager, { data: makeData() }));

    expect(screen.getByText("Kekayaan bersih")).toBeTruthy();
    // 4jt + 500jt + 2jt − 100jt = 406jt
    expect(screen.getByText("Rp406.000.000")).toBeTruthy();
    expect(screen.getByText("Dompet & saldo")).toBeTruthy();
    expect(screen.getByText("Rp4.000.000")).toBeTruthy();
    // Muncul di kotak rincian aset dan di kartu aset "Rumah".
    expect(screen.getAllByText("Rp500.000.000").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("−").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Rp100.000.000")).toBeTruthy();
    expect(screen.getByText("Rumah")).toBeTruthy();
    expect(screen.getByText(/Rumah tinggal/)).toBeTruthy();
    expect(screen.getByText(/Aset diarsipkan \(1\)/)).toBeTruthy();
    expect(screen.getByText("Motor lama")).toBeTruthy();
  });

  it("membuka form tambah aset dengan pilihan jenis dan nilai", () => {
    render(h(AssetsManager, { data: makeData() }));
    fireEvent.click(screen.getByRole("button", { name: "+ Tambah aset" }));

    expect(screen.getByLabelText("Nama aset")).toBeTruthy();
    // Jenis aset memakai pemilih bottom-sheet, bukan <select> bawaan.
    expect(document.querySelector("select")).toBeNull();
    const trigger = screen.getByLabelText("Jenis aset");
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger.textContent).toContain("Properti");

    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Pilih jenis aset" });
    for (const label of [
      "Properti",
      "Kendaraan",
      "Emas & logam mulia",
      "Investasi",
      "Lainnya",
    ]) {
      expect(within(dialog).getByRole("button", { name: new RegExp(label) })).toBeTruthy();
    }
    fireEvent.click(within(dialog).getByRole("button", { name: /Kendaraan/ }));

    const form = trigger.closest("form") as HTMLElement;
    const hiddenKind = form.querySelector('input[type="hidden"][name="kind"]') as HTMLInputElement;
    expect(hiddenKind.value).toBe("vehicle");
    expect(screen.getByLabelText("Jenis aset").textContent).toContain("Kendaraan");

    expect(screen.getByLabelText("Nilai sekarang")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Simpan aset/ })).toBeTruthy();
  });

  it("menampilkan petunjuk migrasi 0015 dan menyembunyikan form saat tabel assets belum ada", () => {
    render(h(AssetsManager, { data: makeData(false) }));

    expect(screen.getByText(/Terapkan migrasi 0015/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "+ Tambah aset" })).toBeNull();
    expect(screen.queryByText("Rumah")).toBeNull();
    // Net worth sementara tetap dihitung dari dompet + piutang − utang.
    expect(screen.getAllByText("−").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Rp94.000.000")).toBeTruthy();
  });
});
