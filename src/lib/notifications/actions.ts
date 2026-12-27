"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { mapDbError } from "@/lib/errors";
import { generateNotifications } from "@/lib/notifications/generate";
import { uuidSchema } from "@/lib/validation";

export type NotificationState = { ok?: boolean; message?: string } | undefined;

const NOT_FOUND = "Notifikasi tidak ditemukan.";

function revalidateNotificationPages() {
  revalidatePath("/notifikasi");
  revalidatePath("/", "layout");
}

/** Tandai satu notifikasi milik pengguna sebagai sudah dibaca. */
export async function markNotificationRead(rawId: string): Promise<NotificationState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { ok: false, message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { data: updated, error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .is("read_at", null)
    .select("id")
    .maybeSingle();

  if (error) return { ok: false, message: mapDbError(error, "Gagal menandai notifikasi.") };
  // Sudah dibaca sebelumnya juga dianggap berhasil.
  if (!updated) return { ok: true };

  revalidateNotificationPages();
  return { ok: true };
}

/** Tandai semua notifikasi belum dibaca milik pengguna sebagai sudah dibaca. */
export async function markAllNotificationsRead(): Promise<NotificationState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("read_at", null);

  if (error) return { ok: false, message: mapDbError(error, "Gagal menandai notifikasi.") };

  revalidateNotificationPages();
  return { ok: true, message: "Semua notifikasi ditandai sudah dibaca." };
}

/** Hapus satu notifikasi milik pengguna. */
export async function deleteNotification(rawId: string): Promise<NotificationState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { ok: false, message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { data: deleted, error } = await supabase
    .from("notifications")
    .delete()
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { ok: false, message: mapDbError(error, "Gagal menghapus notifikasi.") };
  if (!deleted) return { ok: false, message: NOT_FOUND };

  revalidateNotificationPages();
  return { ok: true };
}

/**
 * Periksa dan buat notifikasi baru untuk pengguna yang sedang masuk (ambang
 * budget 80%/100% & pengingat tagihan berulang). Dipanggil dari halaman
 * Notifikasi dan tombol "Periksa lagi"; idempoten terhadap `key`.
 */
export async function refreshNotifications(): Promise<NotificationState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  try {
    const { created } = await generateNotifications(supabase, user.id);
    revalidateNotificationPages();
    return {
      ok: true,
      message:
        created > 0
          ? `${created} notifikasi baru.`
          : "Tidak ada notifikasi baru saat ini.",
    };
  } catch {
    return { ok: false, message: "Gagal memeriksa notifikasi. Coba lagi sebentar lagi." };
  }
}
