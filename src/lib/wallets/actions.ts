"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { mapDbError } from "@/lib/errors";
import { fieldErrors, uuidSchema, walletSchema } from "@/lib/validation";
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
