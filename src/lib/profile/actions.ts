"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { mapDbError } from "@/lib/errors";
import {
  mergeNotificationPrefsMeta,
  resolveNotificationPrefs,
} from "@/lib/notifications/prefs";
import { deleteAccountData } from "@/lib/profile/delete-account";
import { resetFinancialData } from "@/lib/profile/reset-data";
import {
  changePasswordSchema,
  deleteAccountSchema,
  fieldErrors,
  profileFormSchema,
  resetDataSchema,
  themeSchema,
} from "@/lib/validation";
import { type AppTheme } from "@/lib/theme";

export type ProfileState =
  | { fields?: Record<string, string>; message?: string; ok?: boolean }
  | undefined;

export async function updateProfile(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const parsed = profileFormSchema.safeParse({
    full_name: formData.get("full_name") ?? "",
    month_start_day: Number(formData.get("month_start_day") ?? 1),
  });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: parsed.data.full_name,
      month_start_day: parsed.data.month_start_day,
    })
    .eq("id", user.id);

  if (error) return { message: mapDbError(error, "Gagal menyimpan profil. Coba lagi sebentar lagi.") };

  revalidatePath("/", "layout");
  revalidatePath("/pengaturan");
  revalidatePath("/dashboard");
  return { ok: true, message: "Profil diperbarui." };
}

export type ThemeState = { ok?: boolean; message?: string } | undefined;

/**
 * Simpan pilihan tema ke profil. `meta.themeChosen` menandai pilihan sadar
 * pengguna (membedakannya dari default lama kolom `theme` = 'dark').
 * Kegagalan penyimpanan tidak mengganggu tampilan — localStorage tetap dipakai.
 */
export async function saveTheme(theme: AppTheme): Promise<ThemeState> {
  const parsed = themeSchema.safeParse(theme);
  if (!parsed.success) return { ok: false, message: "Tema tidak valid." };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { data: current, error: readError } = await supabase
    .from("profiles")
    .select("meta")
    .eq("id", user.id)
    .maybeSingle();
  if (readError) return { ok: false, message: "Gagal menyimpan tema. Coba lagi sebentar lagi." };

  const meta =
    current?.meta && typeof current.meta === "object" && !Array.isArray(current.meta)
      ? (current.meta as Record<string, unknown>)
      : {};

  const { error } = await supabase
    .from("profiles")
    .update({ theme: parsed.data, meta: { ...meta, themeChosen: true } })
    .eq("id", user.id);

  if (error) return { ok: false, message: "Gagal menyimpan tema. Coba lagi sebentar lagi." };

  revalidatePath("/", "layout");
  revalidatePath("/pengaturan");
  return { ok: true };
}

export type NotificationPrefsState = { ok?: boolean; message?: string } | undefined;

/**
 * Simpan preferensi notifikasi tingkat akun (`profiles.meta.notifPrefs`):
 * - `budget`: peringatan budget 80%/100% (in-app + push),
 * - `daily`: pengingat "catat harian" yang dikirim penjadwal harian,
 * - `recurring`: pengingat tagihan rutin (in-app + push).
 * Kunci `meta` lain (mis. `themeChosen`) dipertahankan.
 */
export async function saveNotificationPrefs(
  input: { budget?: boolean; daily?: boolean; recurring?: boolean; debt?: boolean; hideAmounts?: boolean },
): Promise<NotificationPrefsState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { data: current, error: readError } = await supabase
    .from("profiles")
    .select("meta")
    .eq("id", user.id)
    .maybeSingle();
  if (readError) return { ok: false, message: "Gagal menyimpan preferensi notifikasi. Coba lagi sebentar lagi." };

  const existing = resolveNotificationPrefs(current?.meta);
  const next = {
    budget: typeof input.budget === "boolean" ? input.budget : existing.budget,
    daily: typeof input.daily === "boolean" ? input.daily : existing.daily,
    recurring: typeof input.recurring === "boolean" ? input.recurring : existing.recurring,
    debt: typeof input.debt === "boolean" ? input.debt : existing.debt,
    hideAmounts:
      typeof input.hideAmounts === "boolean" ? input.hideAmounts : existing.hideAmounts,
  };

  const { error } = await supabase
    .from("profiles")
    .update({ meta: mergeNotificationPrefsMeta(current?.meta, next) })
    .eq("id", user.id);
  if (error) return { ok: false, message: mapDbError(error, "Gagal menyimpan preferensi notifikasi. Coba lagi sebentar lagi.") };

  revalidatePath("/", "layout");
  revalidatePath("/pengaturan");
  return { ok: true, message: "Preferensi notifikasi disimpan." };
}

export async function changePassword(
  _prev: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const parsed = changePasswordSchema.safeParse({
    password: formData.get("password") ?? "",
    confirm: formData.get("confirm") ?? "",
  });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Minta tautan reset baru lalu coba lagi." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("same") || msg.includes("different")) {
      return { message: "Password baru harus berbeda dari password lama." };
    }
    if (msg.includes("weak") || msg.includes("password")) {
      return { message: "Password terlalu lemah. Pakai minimal 8 karakter berisi huruf dan angka." };
    }
    return { message: "Gagal mengubah password. Minta tautan reset baru lalu coba lagi." };
  }

  revalidatePath("/pengaturan");
  return { ok: true, message: "Password berhasil diubah." };
}

export type DeleteAccountState = { ok?: boolean; message?: string } | undefined;

/**
 * Hapus akun milik pengguna yang sedang login beserta seluruh datanya.
 * Wajib mengetik "HAPUS" (divalidasi ulang di server). Data lokal di perangkat
 * dibersihkan oleh komponen klien sebelum diarahkan ke /masuk.
 */
export async function deleteAccount(
  _prev: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  const parsed = deleteAccountSchema.safeParse({ confirm: formData.get("confirm") ?? "" });
  if (!parsed.success) {
    return { ok: false, message: "Ketik HAPUS untuk mengonfirmasi penghapusan akun." };
  }

  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const result = await deleteAccountData({
    userId: user.id,
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    adminKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  if (!result.ok) return { ok: false, message: result.message };

  try {
    await supabase.auth.signOut();
  } catch {
    // Akun sudah dihapus; cookie sesi lama tidak berlaku lagi.
  }

  revalidatePath("/", "layout");
  return { ok: true, message: "Akunmu sudah dihapus." };
}

export type ResetDataState = { ok?: boolean; message?: string } | undefined;

/**
 * Reset seluruh data keuangan pengguna tanpa menghapus akun. Wajib mengetik
 * "RESET" (divalidasi ulang di server). Data lokal perangkat (antrean offline
 * & cache halaman) dibersihkan oleh komponen klien setelah berhasil.
 */
export async function resetUserData(
  _prev: ResetDataState,
  formData: FormData,
): Promise<ResetDataState> {
  const parsed = resetDataSchema.safeParse({ confirm: formData.get("confirm") ?? "" });
  if (!parsed.success) {
    return { ok: false, message: "Ketik RESET untuk mengonfirmasi reset data." };
  }

  const { user } = await getCurrentUser();
  if (!user) return { ok: false, message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const result = await resetFinancialData({
    userId: user.id,
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    adminKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  if (!result.ok) return { ok: false, message: result.message };

  revalidatePath("/", "layout");
  return {
    ok: true,
    message: "Semua data keuangan direset. Kategori bawaan sudah disiapkan lagi.",
  };
}
