import type { AssetKind } from "@/types/db";

export const ASSET_KINDS = [
  "property",
  "vehicle",
  "gold",
  "investment",
  "other",
] as const satisfies readonly AssetKind[];

export const ASSET_KIND_META: Record<
  AssetKind,
  { label: string; description: string; color: string }
> = {
  property: {
    label: "Properti",
    description: "Rumah, tanah, apartemen",
    color: "bg-block-blue",
  },
  vehicle: {
    label: "Kendaraan",
    description: "Mobil, motor, sepeda",
    color: "bg-block-orange",
  },
  gold: {
    label: "Emas & logam mulia",
    description: "Emas batangan, perhiasan",
    color: "bg-block-yellow",
  },
  investment: {
    label: "Investasi",
    description: "Saham, reksa dana, deposito, obligasi",
    color: "bg-block-green",
  },
  other: {
    label: "Lainnya",
    description: "Barang berharga lain",
    color: "bg-block-pink",
  },
};

export function normalizeAssetKind(value: unknown): AssetKind | null {
  return typeof value === "string" && (ASSET_KINDS as readonly string[]).includes(value)
    ? (value as AssetKind)
    : null;
}

export interface AssetLike {
  kind: AssetKind;
  value: number;
  archived?: boolean | null;
}

export interface AssetSummary {
  /** Total nilai aset aktif (yang belum diarsipkan). */
  total: number;
  /** Jumlah aset aktif. */
  count: number;
  archivedCount: number;
}

/**
 * Ringkasan aset: hanya aset aktif yang dihitung ke kekayaan bersih; aset
 * arsip tetap dihitung jumlahnya supaya UI bisa menampilkan bagian arsip.
 */
export function summarizeAssets(assets: AssetLike[]): AssetSummary {
  let total = 0;
  let count = 0;
  let archivedCount = 0;
  for (const a of assets) {
    if (a.archived) {
      archivedCount += 1;
      continue;
    }
    count += 1;
    total += Math.max(0, Math.round(a.value));
  }
  return { total, count, archivedCount };
}

export interface NetWorthInput {
  /** Total saldo dompet aktif (termasuk kartu kredit/paylater yang bersaldo negatif). */
  walletTotal: number;
  /** Total nilai aset aktif. */
  assetsTotal: number;
  /** Piutang belum lunas (orang berutang ke kita). */
  receivableOpen: number;
  /** Utang belum lunas (kita berutang). */
  debtOpen: number;
}

export interface NetWorthSummary {
  netWorth: number;
  walletTotal: number;
  assetsTotal: number;
  receivableOpen: number;
  debtOpen: number;
  /** Saldo dompet + aset + piutang (sebelum dikurangi utang). */
  grossAssets: number;
}

/** Kekayaan bersih = dompet + aset + piutang − utang. */
export function computeNetWorth(input: NetWorthInput): NetWorthSummary {
  const walletTotal = Math.round(input.walletTotal);
  const assetsTotal = Math.max(0, Math.round(input.assetsTotal));
  const receivableOpen = Math.max(0, Math.round(input.receivableOpen));
  const debtOpen = Math.max(0, Math.round(input.debtOpen));
  const grossAssets = walletTotal + assetsTotal + receivableOpen;
  return {
    netWorth: grossAssets - debtOpen,
    walletTotal,
    assetsTotal,
    receivableOpen,
    debtOpen,
    grossAssets,
  };
}
