import { assertNoDbError } from "@/lib/errors";
import { isMissingAutoSaveColumn } from "@/lib/goals/auto-save";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type GoalRow = {
  id: string;
  name: string;
  target_amount: number;
  target_date: string | null;
  wallet_id: string | null;
  archived: boolean;
  saved_amount: number;
  auto_save_amount: number;
  auto_save_day: number;
  auto_save_wallet_id: string | null;
  auto_save_last_month: string | null;
};

export type WalletOption = { id: string; name: string; archived: boolean };

export interface GoalsPageData {
  goals: GoalRow[];
  wallets: WalletOption[];
  /** False bila migrasi 0016 (kolom auto-save) belum diterapkan. */
  autoSaveAvailable: boolean;
}

function isMissingSavedColumn(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string };
  return e.code === "42703" && /saved_amount/i.test(e.message ?? "");
}

type GoalSelectRow = Omit<
  GoalRow,
  "saved_amount" | "auto_save_amount" | "auto_save_day" | "auto_save_wallet_id" | "auto_save_last_month"
> & {
  saved_amount?: number | null;
  auto_save_amount?: number | null;
  auto_save_day?: number | null;
  auto_save_wallet_id?: string | null;
  auto_save_last_month?: string | null;
};

/**
 * Semua tujuan tabungan milik pengguna + dompet untuk pilihan "tabung di dompet".
 * Bila migrasi 0009 (kolom `saved_amount`) atau 0016 (kolom auto-save) belum
 * diterapkan, halaman tetap bisa dibuka dengan nilai default.
 */
export async function getGoalsPageData(supabase: SB, userId: string): Promise<GoalsPageData> {
  const selectFull =
    "id, name, target_amount, target_date, wallet_id, archived, saved_amount, auto_save_amount, auto_save_day, auto_save_wallet_id, auto_save_last_month, created_at";
  const selectSavedOnly =
    "id, name, target_amount, target_date, wallet_id, archived, saved_amount, created_at";
  const selectLegacy = "id, name, target_amount, target_date, wallet_id, archived, created_at";

  const fetchGoals = async (columns: string) => {
    const res = await supabase
      .from("goals")
      .select(columns)
      .eq("user_id", userId)
      .order("archived", { ascending: true })
      .order("created_at", { ascending: false });
    return res as {
      data: GoalSelectRow[] | null;
      error: { code?: string; message?: string } | null;
    };
  };

  let savedAvailable = true;
  let autoSaveAvailable = true;
  const loadGoals = async () => {
    const full = await fetchGoals(selectFull);
    if (!full.error) return full;
    if (isMissingAutoSaveColumn(full.error)) {
      autoSaveAvailable = false;
      const savedOnly = await fetchGoals(selectSavedOnly);
      if (!savedOnly.error) return savedOnly;
      if (isMissingSavedColumn(savedOnly.error)) {
        savedAvailable = false;
        return fetchGoals(selectLegacy);
      }
      return savedOnly;
    }
    if (isMissingSavedColumn(full.error)) {
      savedAvailable = false;
      autoSaveAvailable = false;
      return fetchGoals(selectLegacy);
    }
    return full;
  };

  // Goals (dengan fallback migrasi) dan dompet adalah query independen, jadi
  // jalankan bersamaan: halaman menunggu satu round-trip, bukan dua berurutan.
  const [goalsResult, { data: walletRows, error: walletError }] = await Promise.all([
    loadGoals(),
    supabase
      .from("wallets")
      .select("id, name, archived")
      .eq("user_id", userId)
      .order("created_at"),
  ]);
  assertNoDbError(goalsResult.error, "goals");
  assertNoDbError(walletError, "goal wallets");

  const goals = (goalsResult.data ?? []).map((g) => {
    const autoDay = Number(g.auto_save_day);
    return {
      id: g.id,
      name: g.name,
      target_amount: Number(g.target_amount),
      target_date: g.target_date,
      wallet_id: g.wallet_id,
      archived: Boolean(g.archived),
      saved_amount: savedAvailable ? Number(g.saved_amount ?? 0) : 0,
      auto_save_amount: autoSaveAvailable ? Number(g.auto_save_amount ?? 0) : 0,
      auto_save_day:
        autoSaveAvailable && Number.isFinite(autoDay) && autoDay >= 1 && autoDay <= 28 ? autoDay : 1,
      auto_save_wallet_id: autoSaveAvailable ? (g.auto_save_wallet_id ?? null) : null,
      auto_save_last_month: autoSaveAvailable ? (g.auto_save_last_month ?? null) : null,
    };
  });

  return { goals, wallets: (walletRows ?? []) as WalletOption[], autoSaveAvailable };
}

export { isMissingSavedColumn };
