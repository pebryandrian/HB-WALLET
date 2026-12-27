import { assertNoDbError } from "@/lib/errors";
import type { CategoryType, ImportRecord, WalletType } from "@/types/db";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type ImportWallet = { id: string; name: string; type: WalletType; archived: boolean };
export type ImportCategory = { id: string; name: string; type: CategoryType; icon: string; archived: boolean };

export interface ImportHistoryRow {
  id: string;
  status: ImportRecord["status"];
  created_at: string;
  raw: Record<string, unknown>;
}

export interface ImportsPageData {
  wallets: ImportWallet[];
  categories: ImportCategory[];
  history: ImportHistoryRow[];
}

/** Dompet, kategori, dan riwayat impor terakhir milik pengguna. */
export async function getImportsPageData(supabase: SB, userId: string): Promise<ImportsPageData> {
  const [walletsRes, categoriesRes, historyRes] = await Promise.all([
    supabase
      .from("wallets")
      .select("id, name, type, archived")
      .eq("user_id", userId)
      .order("created_at"),
    supabase
      .from("categories")
      .select("id, name, type, icon, archived")
      .eq("user_id", userId)
      .order("type")
      .order("sort_order"),
    supabase
      .from("imports")
      .select("id, status, raw, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  assertNoDbError(walletsRes.error, "import wallets");
  assertNoDbError(categoriesRes.error, "import categories");
  assertNoDbError(historyRes.error, "import history");

  return {
    wallets: (walletsRes.data ?? []) as ImportWallet[],
    categories: (categoriesRes.data ?? []) as ImportCategory[],
    history: ((historyRes.data ?? []) as ImportHistoryRow[]).map((h) => ({
      id: h.id,
      status: h.status,
      created_at: h.created_at,
      raw: h.raw ?? {},
    })),
  };
}
