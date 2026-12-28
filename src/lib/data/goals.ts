import { assertNoDbError } from "@/lib/errors";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type GoalRow = {
  id: string;
  name: string;
  target_amount: number;
  target_date: string | null;
  wallet_id: string | null;
  archived: boolean;
  saved_amount: number;
};

export type WalletOption = { id: string; name: string; archived: boolean };

export interface GoalsPageData {
  goals: GoalRow[];
  wallets: WalletOption[];
}

function isMissingSavedColumn(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string };
  return e.code === "42703" && /saved_amount/i.test(e.message ?? "");
}

/**
 * Semua tujuan tabungan milik pengguna + dompet untuk pilihan "tabung di dompet".
 * Bila migrasi 0009 (kolom `saved_amount`) belum diterapkan, setoran dianggap 0
 * sehingga halaman tetap bisa dibuka.
 */
export async function getGoalsPageData(supabase: SB, userId: string): Promise<GoalsPageData> {
  const selectWithSaved =
    "id, name, target_amount, target_date, wallet_id, archived, saved_amount, created_at";
  const selectLegacy = "id, name, target_amount, target_date, wallet_id, archived, created_at";

  type GoalSelectRow = Omit<GoalRow, "saved_amount"> & { saved_amount?: number };

  let savedAvailable = true;
  const withSaved = async () => {
    const res = await supabase
      .from("goals")
      .select(selectWithSaved)
      .eq("user_id", userId)
      .order("archived", { ascending: true })
      .order("created_at", { ascending: false });
    return res as { data: GoalSelectRow[] | null; error: { code?: string; message?: string } | null };
  };
  const legacy = async () => {
    const res = await supabase
      .from("goals")
      .select(selectLegacy)
      .eq("user_id", userId)
      .order("archived", { ascending: true })
      .order("created_at", { ascending: false });
    return res as { data: GoalSelectRow[] | null; error: { code?: string; message?: string } | null };
  };

  // Goals (with a legacy fallback) and wallets are independent queries, so run
  // them together: the page waits for one round-trip, not two in a row.
  const [goalsResult, { data: walletRows, error: walletError }] = await Promise.all([
    (async () => {
      const first = await withSaved();
      if (first.error && isMissingSavedColumn(first.error)) {
        savedAvailable = false;
        return legacy();
      }
      return first;
    })(),
    supabase
      .from("wallets")
      .select("id, name, archived")
      .eq("user_id", userId)
      .order("created_at"),
  ]);
  assertNoDbError(goalsResult.error, "goals");
  assertNoDbError(walletError, "goal wallets");

  const goals = (goalsResult.data ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    target_amount: Number(g.target_amount),
    target_date: g.target_date,
    wallet_id: g.wallet_id,
    archived: Boolean(g.archived),
    saved_amount: savedAvailable ? Number(g.saved_amount ?? 0) : 0,
  }));

  return { goals, wallets: (walletRows ?? []) as WalletOption[] };
}

export { isMissingSavedColumn };
