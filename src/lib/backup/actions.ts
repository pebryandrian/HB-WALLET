"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { mapDbError } from "@/lib/errors";
import { isMissingAutoSaveColumn } from "@/lib/goals/auto-save";
import { backupFileSchema } from "./schema";

export type RestoreBackupState = { ok?: boolean; message?: string } | undefined;

/** Batas ukuran file backup yang diterima (karakter JSON, ± 8 MB). */
const MAX_BACKUP_CHARS = 8_000_000;

function newId(): string {
  return crypto.randomUUID();
}

/**
 * Pulihkan data dari file backup JSON buatan menu "Unduh backup".
 *
 * Semua data pribadi pengguna saat ini (dompet, kategori, transaksi, budget,
 * tujuan, utang/piutang, aset, aturan berulang) diganti dengan isi backup.
 * ID dibuat ulang dan relasi antar-tabel dipetakan ulang, sehingga backup aman
 * dipulihkan ke akun mana pun tanpa bentrok dengan data akun lain. Preferensi
 * akun (tema, tanggal gajian, preferensi notifikasi) dan berbagi budget tidak
 * disentuh.
 */
export async function restoreBackup(rawJson: string): Promise<RestoreBackupState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: "Sesi habis. Muat ulang halaman lalu coba lagi." };
  if (typeof rawJson !== "string" || rawJson.trim() === "") {
    return { ok: false, message: "File backup kosong." };
  }
  if (rawJson.length > MAX_BACKUP_CHARS) {
    return { ok: false, message: "File backup terlalu besar (maksimal sekitar 8 MB)." };
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(rawJson);
  } catch {
    return { ok: false, message: "File backup bukan JSON yang valid." };
  }
  const parsed = backupFileSchema.safeParse(decoded);
  if (!parsed.success) {
    return { ok: false, message: "Format backup tidak dikenali atau rusak." };
  }
  const data = parsed.data.data;
  const userId = user.id;

  // 1) Bersihkan data lama milik pengguna (anak dulu agar FK tidak menahan).
  const deleteOrder = [
    "transactions",
    "budgets",
    "goals",
    "recurring_rules",
    "debts",
    "assets",
    "categories",
    "wallets",
  ] as const;
  for (const table of deleteOrder) {
    const { error } = await supabase.from(table).delete().eq("user_id", userId);
    if (error) return { ok: false, message: mapDbError(error, `Gagal membersihkan data lama (${table}).`) };
  }

  // 2) Peta ID lama → ID baru untuk mempertahankan relasi.
  const walletMap = new Map(data.wallets.map((w) => [w.id, newId()]));
  const categoryMap = new Map(data.categories.map((c) => [c.id, newId()]));
  const ruleMap = new Map(data.recurring_rules.map((r) => [r.id, newId()]));

  // 3) Masukkan data baru sesuai urutan FK: induk dulu.
  if (data.wallets.length > 0) {
    const { error } = await supabase.from("wallets").insert(
      data.wallets.map((w) => ({
        id: walletMap.get(w.id) as string,
        user_id: userId,
        name: w.name,
        type: w.type,
        initial_balance: w.initial_balance,
        color: w.color,
        archived: w.archived,
      })),
    );
    if (error) return { ok: false, message: mapDbError(error, "Gagal memulihkan dompet.") };
  }

  if (data.categories.length > 0) {
    const { error } = await supabase.from("categories").insert(
      data.categories.map((c) => ({
        id: categoryMap.get(c.id) as string,
        user_id: userId,
        name: c.name,
        icon: c.icon,
        type: c.type,
        keywords: c.keywords,
        archived: c.archived,
        sort_order: c.sort_order,
        bucket: c.bucket,
      })),
    );
    if (error) return { ok: false, message: mapDbError(error, "Gagal memulihkan kategori.") };
  }

  // Aturan berulang sebelum transaksi (transactions.recurring_id → recurring_rules).
  const restorableRules = data.recurring_rules.filter((r) => walletMap.has(r.template.wallet_id));
  if (restorableRules.length > 0) {
    const { error } = await supabase.from("recurring_rules").insert(
      restorableRules.map((r) => ({
        id: ruleMap.get(r.id) as string,
        user_id: userId,
        name: r.name,
        template: {
          type: r.template.type,
          wallet_id: walletMap.get(r.template.wallet_id) as string,
          to_wallet_id: r.template.to_wallet_id ? (walletMap.get(r.template.to_wallet_id) ?? null) : null,
          category_id: r.template.category_id ? (categoryMap.get(r.template.category_id) ?? null) : null,
          amount: r.template.amount,
          note: r.template.note ?? null,
        },
        frequency: r.frequency,
        next_run: r.next_run,
        last_run: r.last_run,
        remind_days_before: r.remind_days_before,
        auto_post: r.auto_post,
        active: r.active,
      })),
    );
    if (error) return { ok: false, message: mapDbError(error, "Gagal memulihkan transaksi berulang.") };
  }

  const restorableBudgets = data.budgets.filter((b) => b.category_id === null || categoryMap.has(b.category_id));
  if (restorableBudgets.length > 0) {
    const { error } = await supabase.from("budgets").insert(
      restorableBudgets.map((b) => ({
        id: newId(),
        user_id: userId,
        category_id: b.category_id ? (categoryMap.get(b.category_id) ?? null) : null,
        month: b.month,
        amount: b.amount,
        rollover: b.rollover,
        mode: b.mode,
        bucket: b.bucket,
      })),
    );
    if (error) return { ok: false, message: mapDbError(error, "Gagal memulihkan budget.") };
  }

  if (data.goals.length > 0) {
    const goalRows = data.goals.map((g) => ({
      id: newId(),
      user_id: userId,
      name: g.name,
      target_amount: g.target_amount,
      target_date: g.target_date,
      wallet_id: g.wallet_id ? (walletMap.get(g.wallet_id) ?? null) : null,
      archived: g.archived,
      saved_amount: g.saved_amount,
      auto_save_amount: g.auto_save_amount,
      auto_save_day: g.auto_save_day,
      auto_save_wallet_id: g.auto_save_wallet_id
        ? (walletMap.get(g.auto_save_wallet_id) ?? null)
        : null,
      auto_save_last_month: null,
    }));
    let { error } = await supabase.from("goals").insert(goalRows);
    if (error && isMissingAutoSaveColumn(error)) {
      // Sebelum migrasi 0016: pulihkan tujuan tanpa konfigurasi auto-save.
      const legacyRows = goalRows.map((g) => ({
        id: g.id,
        user_id: g.user_id,
        name: g.name,
        target_amount: g.target_amount,
        target_date: g.target_date,
        wallet_id: g.wallet_id,
        archived: g.archived,
        saved_amount: g.saved_amount,
      }));
      ({ error } = await supabase.from("goals").insert(legacyRows));
    }
    if (error) return { ok: false, message: mapDbError(error, "Gagal memulihkan tujuan tabungan.") };
  }

  if (data.debts.length > 0) {
    const { error } = await supabase.from("debts").insert(
      data.debts.map((d) => ({
        id: newId(),
        user_id: userId,
        kind: d.kind,
        counterparty: d.counterparty,
        amount: d.amount,
        due_date: d.due_date,
        settled_at: d.settled_at,
        note: d.note,
      })),
    );
    if (error) return { ok: false, message: mapDbError(error, "Gagal memulihkan utang/piutang.") };
  }

  if (data.assets.length > 0) {
    const { error } = await supabase.from("assets").insert(
      data.assets.map((a) => ({
        id: newId(),
        user_id: userId,
        name: a.name,
        kind: a.kind,
        value: a.value,
        note: a.note,
        archived: a.archived,
      })),
    );
    if (error) return { ok: false, message: mapDbError(error, "Gagal memulihkan aset.") };
  }

  const restorableTransactions = data.transactions.filter((t) => walletMap.has(t.wallet_id));
  if (restorableTransactions.length > 0) {
    const { error } = await supabase.from("transactions").insert(
      restorableTransactions.map((t) => ({
        id: newId(),
        user_id: userId,
        wallet_id: walletMap.get(t.wallet_id) as string,
        to_wallet_id: t.to_wallet_id ? (walletMap.get(t.to_wallet_id) ?? null) : null,
        category_id: t.category_id ? (categoryMap.get(t.category_id) ?? null) : null,
        type: t.type,
        amount: t.amount,
        description: t.description,
        note: t.note,
        date: t.date,
        recurring_id: t.recurring_id ? (ruleMap.get(t.recurring_id) ?? null) : null,
        deleted_at: null,
      })),
    );
    if (error) return { ok: false, message: mapDbError(error, "Gagal memulihkan transaksi.") };
  }

  revalidatePath("/", "layout");
  return {
    ok: true,
    message: `Data dipulihkan: ${data.wallets.length} dompet, ${data.categories.length} kategori, ${restorableBudgets.length} budget, ${restorableTransactions.length} transaksi, ${data.goals.length} tujuan, ${data.debts.length} utang/piutang, ${data.assets.length} aset, ${restorableRules.length} aturan berulang.`,
  };
}
