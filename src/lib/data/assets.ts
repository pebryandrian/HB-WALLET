import { getDebts } from "@/lib/data/debts";
import { getWalletsWithBalance } from "@/lib/data/finance";
import { assertNoDbError, isMissingMigrationObject } from "@/lib/errors";
import {
  computeNetWorth,
  normalizeAssetKind,
  summarizeAssets,
  type AssetSummary,
  type NetWorthSummary,
} from "@/lib/finance/assets";
import { summarizeDebts } from "@/lib/finance/debts";
import type { AssetKind } from "@/types/db";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type AssetRow = {
  id: string;
  name: string;
  kind: AssetKind;
  value: number;
  note: string | null;
  archived: boolean;
  created_at: string;
};

export interface AssetsPageData {
  assets: AssetRow[];
  /** False bila migrasi 0015 (tabel `assets`) belum diterapkan. */
  assetsAvailable: boolean;
  assetSummary: AssetSummary;
  netWorth: NetWorthSummary;
}

type AssetSelectRow = {
  id: string;
  name: string;
  kind: string;
  value: number | string;
  note: string | null;
  archived: boolean | null;
  created_at: string;
};

/**
 * Data halaman `/aset`: daftar aset + ringkasan kekayaan bersih dari saldo
 * dompet aktif, nilai aset aktif, piutang belum lunas, dan utang belum lunas.
 * Bila tabel `assets` belum ada (migrasi 0015 belum diterapkan), halaman tetap
 * tampil dengan aset kosong dan `assetsAvailable: false`.
 */
export async function getAssetsPageData(supabase: SB, userId: string): Promise<AssetsPageData> {
  const [assetsResult, walletData, debts] = await Promise.all([
    supabase
      .from("assets")
      .select("id, name, kind, value, note, archived, created_at")
      .eq("user_id", userId)
      .order("archived", { ascending: true })
      .order("created_at", { ascending: false }),
    getWalletsWithBalance(supabase, userId),
    getDebts(supabase, userId),
  ]);

  let assetsAvailable = true;
  let assets: AssetRow[] = [];

  if (assetsResult.error) {
    if (!isMissingMigrationObject(assetsResult.error)) {
      assertNoDbError(assetsResult.error, "assets");
    }
    assetsAvailable = false;
  } else {
    const rows = ((assetsResult.data ?? []) as AssetSelectRow[]).map((a) => ({
      id: a.id,
      name: a.name,
      kind: normalizeAssetKind(a.kind) ?? "other",
      value: Number(a.value),
      note: a.note,
      archived: Boolean(a.archived),
      created_at: a.created_at,
    }));
    assets = rows.sort((a, b) => {
      const aArchived = a.archived ? 1 : 0;
      const bArchived = b.archived ? 1 : 0;
      if (aArchived !== bArchived) return aArchived - bArchived;
      return b.created_at.localeCompare(a.created_at);
    });
  }

  const assetSummary = summarizeAssets(assets);
  const debtSummary = summarizeDebts(debts);
  const netWorth = computeNetWorth({
    walletTotal: walletData.total,
    assetsTotal: assetSummary.total,
    receivableOpen: debtSummary.receivableOpen,
    debtOpen: debtSummary.debtOpen,
  });

  return { assets, assetsAvailable, assetSummary, netWorth };
}
