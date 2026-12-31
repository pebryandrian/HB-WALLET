import { insertLedgerTransaction } from "@/lib/transactions/ledger";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

type AutoSaveGoalRow = {
  id: string;
  name: string | null;
  target_amount: number;
  saved_amount: number | null;
  wallet_id: string | null;
  auto_save_amount: number | null;
  auto_save_day: number | null;
  auto_save_wallet_id: string | null;
  auto_save_last_month: string | null;
};

export type GoalAutoSaveResult = {
  /** Jumlah setoran otomatis yang berhasil dicatat. */
  applied: number;
  /** True bila migrasi 0016 (atau 0009) belum diterapkan. */
  unavailable: boolean;
  /** Jumlah tujuan yang gagal diproses karena kesalahan database. */
  failed: number;
};

/** True untuk galat Postgres "column ... does not exist" pada kolom auto-save. */
export function isMissingAutoSaveColumn(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string };
  return e.code === "42703" && /auto_save/i.test(e.message ?? "");
}

function isMissingGoalAutoSaveSchema(error: unknown): boolean {
  if (isMissingAutoSaveColumn(error)) return true;
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string };
  return e.code === "42703" && /saved_amount/i.test(e.message ?? "");
}

/**
 * Proses setoran otomatis bulanan untuk satu pengguna.
 *
 * Idempoten per bulan lewat `auto_save_last_month` (YYYY-MM-01), hanya untuk
 * tujuan aktif yang `auto_save_amount > 0` dan tanggal `auto_save_day` (1-28)
 * sudah tercapai. Nominal dijepit ke sisa target. Bila tujuan punya dompet
 * tertaut dan `auto_save_wallet_id` diisi, setoran dicatat sebagai transfer
 * dari dompet sumber ke dompet tujuan (dompet sumber harus milik pengguna dan
 * tidak diarsipkan); bila tidak, hanya progres `saved_amount` yang bertambah.
 *
 * Pembaruan tujuan memakai syarat `saved_amount` dan `auto_save_last_month`
 * yang dibaca sebelumnya, sehingga dua pemanggil bersamaan tidak bisa
 * mencatat setoran ganda; transfer yang terlanjur dibuat akan dihapus bila
 * pembaruan tujuan gagal.
 */
export async function autoSaveGoalsDue(
  supabase: SB,
  userId: string,
  todayISO: string,
): Promise<GoalAutoSaveResult> {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayISO);
  if (!match) return { applied: 0, unavailable: false, failed: 0 };
  const monthKey = `${match[1]}-${match[2]}`;
  const monthStart = `${monthKey}-01`;
  const todayDay = Number(match[3]);

  const { data: goalRows, error: goalError } = await supabase
    .from("goals")
    .select(
      "id, name, target_amount, saved_amount, wallet_id, auto_save_amount, auto_save_day, auto_save_wallet_id, auto_save_last_month",
    )
    .eq("user_id", userId)
    .eq("archived", false);
  if (goalError) {
    if (isMissingGoalAutoSaveSchema(goalError)) {
      return { applied: 0, unavailable: true, failed: 0 };
    }
    return { applied: 0, unavailable: false, failed: 1 };
  }

  const due = ((goalRows ?? []) as unknown as AutoSaveGoalRow[]).filter((goal) => {
    const amount = Math.trunc(Number(goal.auto_save_amount ?? 0));
    if (!Number.isFinite(amount) || amount <= 0) return false;
    const day = Number(goal.auto_save_day ?? 1);
    if (!Number.isFinite(day) || day < 1 || day > 28 || todayDay < day) return false;
    const lastMonth =
      typeof goal.auto_save_last_month === "string"
        ? goal.auto_save_last_month.slice(0, 7)
        : null;
    if (lastMonth && lastMonth >= monthKey) return false;
    return Number(goal.target_amount ?? 0) > Number(goal.saved_amount ?? 0);
  });
  if (due.length === 0) return { applied: 0, unavailable: false, failed: 0 };

  const walletMap = new Map<string, { archived: boolean }>();
  if (due.some((goal) => Boolean(goal.auto_save_wallet_id))) {
    const { data: walletRows, error: walletError } = await supabase
      .from("wallets")
      .select("id, archived")
      .eq("user_id", userId);
    if (walletError) return { applied: 0, unavailable: false, failed: 1 };
    for (const row of (walletRows ?? []) as { id?: string; archived?: boolean }[]) {
      if (typeof row.id === "string") {
        walletMap.set(row.id, { archived: Boolean(row.archived) });
      }
    }
  }

  let appliedCount = 0;
  let failed = 0;

  for (const goal of due) {
    const autoAmount = Math.trunc(Number(goal.auto_save_amount ?? 0));
    const target = Number(goal.target_amount ?? 0);
    const saved = Number(goal.saved_amount ?? 0);
    const applied = Math.min(autoAmount, target - saved);
    if (!Number.isFinite(applied) || applied <= 0) continue;

    const goalWalletId = goal.wallet_id;
    const sourceWalletId = goal.auto_save_wallet_id ?? null;
    if (sourceWalletId) {
      if (!goalWalletId || goalWalletId === sourceWalletId) continue;
      const source = walletMap.get(sourceWalletId);
      const destination = walletMap.get(goalWalletId);
      if (!source || source.archived || !destination) continue;
    }

    let transactionId: string | null = null;
    if (sourceWalletId) {
      const { id, error: txError } = await insertLedgerTransaction(supabase, {
        userId,
        type: "transfer",
        walletId: sourceWalletId,
        toWalletId: goalWalletId,
        categoryId: null,
        amount: applied,
        description: `Setoran otomatis tujuan: ${goal.name ?? "Tujuan"}`,
        date: todayISO,
      });
      if (txError || !id) {
        failed += 1;
        continue;
      }
      transactionId = id;
    }

    const baseUpdate = supabase
      .from("goals")
      .update({ saved_amount: saved + applied, auto_save_last_month: monthStart })
      .eq("id", goal.id)
      .eq("user_id", userId)
      .eq("archived", false)
      .eq("saved_amount", saved);
    const conditionalUpdate = goal.auto_save_last_month
      ? baseUpdate.eq("auto_save_last_month", goal.auto_save_last_month)
      : baseUpdate.is("auto_save_last_month", null);
    const { data: updated, error: updateError } = await conditionalUpdate.select("id").maybeSingle();

    if (updateError || !updated) {
      // Jangan tinggalkan transfer tanpa perubahan tujuan.
      if (transactionId) {
        await supabase.from("transactions").delete().eq("id", transactionId).eq("user_id", userId);
      }
      if (updateError) failed += 1;
      continue;
    }
    appliedCount += 1;
  }

  return { applied: appliedCount, unavailable: false, failed };
}
