"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { getWalletsWithBalance } from "@/lib/data/finance";
import { mapDbError } from "@/lib/errors";
import { formatRupiah } from "@/lib/finance/format";
import { toISODate, todayOf } from "@/lib/finance/period";
import { generateNotifications } from "@/lib/notifications/generate";
import { insertLedgerTransaction } from "@/lib/transactions/ledger";
import {
  MAX_AMOUNT,
  fieldErrors,
  uuidSchema,
  walletAdjustSchema,
  walletSchema,
} from "@/lib/validation";
import type { WalletType } from "@/types/db";

export type WalletState =
  | { fields?: Record<string, string>; message?: string; ok?: boolean }
  | undefined;

const NOT_FOUND = "Dompet tidak ditemukan.";

function revalidateWalletPages() {
  revalidatePath("/dashboard");
  revalidatePath("/dompet");
  revalidatePath("/onboarding");
}

function parseForm(formData: FormData) {
  return walletSchema.safeParse({
    name: formData.get("name"),
    type: formData.get("type"),
    initial_balance: Number(formData.get("initial_balance") ?? 0),
    color: formData.get("color") || null,
  });
}

export async function createWallet(_prev: WalletState, formData: FormData): Promise<WalletState> {
  const parsed = parseForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { data: inserted, error } = await supabase
    .from("wallets")
    .insert({
      user_id: user.id,
      name: parsed.data.name,
      type: parsed.data.type as WalletType,
      initial_balance: parsed.data.initial_balance,
      color: parsed.data.color ?? null,
    })
    .select("id")
    .single();

  if (error) {
    return { message: mapDbError(error, "Gagal menyimpan dompet. Coba lagi sebentar lagi.") };
  }
  if (!inserted) return { message: "Gagal menyimpan dompet. Coba lagi sebentar lagi." };

  revalidateWalletPages();
  return { ok: true, message: `Dompet "${parsed.data.name}" dibuat.` };
}

export async function updateWallet(_prev: WalletState, formData: FormData): Promise<WalletState> {
  const idParsed = uuidSchema.safeParse(formData.get("id"));
  if (!idParsed.success) return { message: NOT_FOUND };
  const id = idParsed.data;

  const parsed = parseForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { data: updated, error } = await supabase
    .from("wallets")
    .update({
      name: parsed.data.name,
      type: parsed.data.type as WalletType,
      initial_balance: parsed.data.initial_balance,
      color: parsed.data.color ?? null,
    })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal menyimpan perubahan.") };
  if (!updated) return { message: NOT_FOUND };

  revalidateWalletPages();
  return { ok: true, message: "Perubahan disimpan." };
}

export async function setWalletArchived(id: string, archived: boolean): Promise<WalletState> {
  const idParsed = uuidSchema.safeParse(id);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: updated, error } = await supabase
    .from("wallets")
    .update({ archived })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal mengubah status dompet.") };
  if (!updated) return { message: NOT_FOUND };

  revalidateWalletPages();
  return { ok: true, message: archived ? "Dompet diarsipkan." : "Dompet diaktifkan lagi." };
}

const ADJUST_CATEGORY_NAME = "Penyesuaian saldo";

type ActionSupabase = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

/**
 * Cari kategori "Penyesuaian saldo" untuk tipe pemasukan/pengeluaran; buat
 * bila belum ada, atau aktifkan lagi bila sebelumnya diarsipkan.
 */
async function ensureAdjustCategory(
  supabase: ActionSupabase,
  userId: string,
  type: "income" | "expense",
): Promise<{ id: string | null; error: unknown }> {
  const { data: rows, error: findError } = await supabase
    .from("categories")
    .select("id, name, archived")
    .eq("user_id", userId)
    .eq("type", type)
    .order("sort_order");
  if (findError) return { id: null, error: findError };

  const list = (rows ?? []) as Array<{ id: string; name: string; archived?: boolean }>;
  const match = list.find(
    (c) => c.name.trim().toLowerCase() === ADJUST_CATEGORY_NAME.toLowerCase(),
  );
  if (match) {
    if (match.archived) {
      const { error: restoreError } = await supabase
        .from("categories")
        .update({ archived: false })
        .eq("id", match.id)
        .eq("user_id", userId);
      if (restoreError) return { id: null, error: restoreError };
    }
    return { id: match.id, error: null };
  }

  const { data: inserted, error: insertError } = await supabase
    .from("categories")
    .insert({
      user_id: userId,
      name: ADJUST_CATEGORY_NAME,
      type,
      icon: "tag",
      archived: false,
    })
    .select("id")
    .single();
  if (insertError) {
    // Balapan dua permintaan: ambil kategori yang mungkin baru dibuat.
    const { data: raced } = await supabase
      .from("categories")
      .select("id")
      .eq("user_id", userId)
      .eq("type", type)
      .eq("name", ADJUST_CATEGORY_NAME)
      .maybeSingle();
    if (raced?.id) return { id: raced.id, error: null };
    return { id: null, error: insertError };
  }
  return { id: inserted?.id ?? null, error: insertError };
}

/**
 * Sesuaikan saldo dompet ke saldo asli (rekonsiliasi). Selisih antara saldo
 * tercatat dan saldo asli dicatat sebagai satu transaksi pemasukan atau
 * pengeluaran berkategori "Penyesuaian saldo".
 */
export async function adjustWalletBalance(
  _prev: WalletState,
  formData: FormData,
): Promise<WalletState> {
  const rawActual = formData.get("actual_balance");
  const parsed = walletAdjustSchema.safeParse({
    wallet_id: formData.get("wallet_id"),
    actual_balance:
      typeof rawActual === "string" && rawActual.trim() !== "" ? Number(rawActual) : Number.NaN,
  });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { wallets, balances } = await getWalletsWithBalance(supabase, user.id);
  const wallet = wallets.find((w) => w.id === parsed.data.wallet_id);
  if (!wallet) return { message: NOT_FOUND };
  if (wallet.archived) {
    return { message: "Dompet sudah diarsipkan. Aktifkan dulu untuk menyesuaikan saldo." };
  }

  const currentBalance = balances.get(wallet.id) ?? 0;
  const actual = Math.trunc(parsed.data.actual_balance);
  const delta = actual - currentBalance;
  if (delta === 0) {
    return {
      ok: false,
      message: "Saldo tercatat sudah sama dengan saldo asli. Tidak ada penyesuaian yang dibuat.",
    };
  }
  if (Math.abs(delta) > MAX_AMOUNT) return { message: "Selisih saldo terlalu besar." };

  const type: "income" | "expense" = delta > 0 ? "income" : "expense";
  const category = await ensureAdjustCategory(supabase, user.id, type);
  if (!category.id) {
    return { message: mapDbError(category.error, "Gagal menyiapkan kategori penyesuaian saldo.") };
  }

  const { id, error } = await insertLedgerTransaction(supabase, {
    userId: user.id,
    type,
    walletId: wallet.id,
    categoryId: category.id,
    amount: Math.abs(delta),
    description: ADJUST_CATEGORY_NAME,
    date: toISODate(todayOf()),
  });
  if (error || !id) {
    return {
      message: mapDbError(error, "Gagal menyimpan penyesuaian saldo. Coba lagi sebentar lagi."),
    };
  }

  try {
    await generateNotifications(supabase, user.id);
  } catch {
    // notifikasi akan dibuat saat halaman Notifikasi dibuka
  }

  revalidateWalletPages();
  revalidatePath(`/dompet/${wallet.id}`);
  revalidatePath("/transaksi");
  revalidatePath("/laporan");
  revalidatePath("/budget");
  revalidatePath("/notifikasi");

  return {
    ok: true,
    message:
      `Saldo ${wallet.name} disesuaikan ${delta > 0 ? "+" : "−"}${formatRupiah(Math.abs(delta))} ` +
      `dan dicatat sebagai ${type === "income" ? "pemasukan" : "pengeluaran"}.`,
  };
}

/**
 * Hapus permanen. Ditolak bila dompet masih punya transaksi — lebih aman
 * diarsipkan supaya riwayat tidak ikut hilang.
 */
export async function deleteWallet(id: string): Promise<WalletState> {
  const idParsed = uuidSchema.safeParse(id);
  if (!idParsed.success) return { message: NOT_FOUND };
  const walletId = idParsed.data;

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  // `walletId` is a validated UUID before it is used in the PostgREST filter.
  const { count, error: countError } = await supabase
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .or(`wallet_id.eq.${walletId},to_wallet_id.eq.${walletId}`);

  if (countError) {
    return { message: "Gagal memeriksa pemakaian dompet. Coba lagi sebentar lagi." };
  }

  if ((count ?? 0) > 0) {
    return {
      message: `Dompet ini dipakai di ${count} transaksi. Arsipkan saja supaya riwayatnya tetap utuh.`,
    };
  }

  const { data: deleted, error } = await supabase
    .from("wallets")
    .delete()
    .eq("id", walletId)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal menghapus dompet.") };
  if (!deleted) return { message: NOT_FOUND };

  revalidateWalletPages();
  return { ok: true, message: "Dompet dihapus." };
}
