"use server";

import { getCurrentUser } from "@/lib/auth/session";
import { isMissingMigrationObject, mapDbError } from "@/lib/errors";
import {
  buildTestPushPayload,
  normalizePushSubscription,
  type PushKindPref,
} from "@/lib/notifications/push";
import { getVapidConfigFromEnv, sendWebPush } from "@/lib/notifications/web-push";

export type PushState = { ok?: boolean; message?: string; id?: string } | undefined;

const SESSION_EXPIRED = "Sesi habis. Muat ulang halaman lalu coba lagi.";
const NEEDS_MIGRATION =
  "Fitur notifikasi push belum aktif. Terapkan migrasi 0011 di Supabase terlebih dahulu.";

function pushUnavailableMessage(): PushState {
  return { ok: false, message: "Pengiriman push belum dikonfigurasi di server (butuh kunci VAPID)." };
}

/**
 * Simpan/perbarui langganan push perangkat ini untuk pengguna yang sedang masuk.
 * Endpoint unik: bila perangkat yang sama mendaftar ulang (mis. setelah ganti
 * akun atau izin di-reset), baris endpoint itu diarahkan ke pengguna sekarang.
 * Hanya menerima saat kunci VAPID sudah dikonfigurasi supaya langganan tidak
 * pernah tersimpan tanpa bisa dipakai.
 */
export async function savePushSubscription(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
}): Promise<PushState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SESSION_EXPIRED };

  const vapid = getVapidConfigFromEnv();
  if (!vapid) return pushUnavailableMessage();

  const normalized = normalizePushSubscription(input);
  if ("error" in normalized) return { ok: false, message: normalized.error };
  const { endpoint, p256dh, auth } = normalized.subscription;

  const { data: existing, error: lookupError } = await supabase
    .from("push_subscriptions")
    .select("id, user_id")
    .eq("endpoint", endpoint)
    .maybeSingle();
  if (lookupError) {
    if (isMissingMigrationObject(lookupError)) return { ok: false, message: NEEDS_MIGRATION };
    return { ok: false, message: mapDbError(lookupError, "Gagal menyimpan langganan notifikasi.") };
  }

  if (existing) {
    const { data: updated, error } = await supabase
      .from("push_subscriptions")
      .update({
        user_id: user.id,
        p256dh,
        auth,
        user_agent: (input.userAgent ?? "").slice(0, 300) || null,
      })
      .eq("endpoint", endpoint)
      .select("id")
      .maybeSingle();
    if (error) return { ok: false, message: mapDbError(error, "Gagal menyimpan langganan notifikasi.") };
    if (updated?.id) return { ok: true, id: updated.id, message: "Notifikasi push diaktifkan di perangkat ini." };
    // RLS menolak update baris milik pengguna lain: pindahkan kepemilikan
    // dengan menghapus baris lama? Tidak bisa (policy delete milik pemilik),
    // jadi pakai insert baru dengan endpoint sama tidak mungkin (unik).
    // Praktiknya browser membuat endpoint baru saat akun berbeda login.
    return { ok: false, message: "Langganan perangkat ini terdaftar di akun lain. Cabut izin notifikasi lalu aktifkan lagi." };
  }

  const { data: inserted, error } = await supabase
    .from("push_subscriptions")
    .insert({
      user_id: user.id,
      endpoint,
      p256dh,
      auth,
      user_agent: (input.userAgent ?? "").slice(0, 300) || null,
      budget_enabled: true,
      recurring_enabled: true,
    })
    .select("id")
    .single();
  if (error) {
    if (isMissingMigrationObject(error)) return { ok: false, message: NEEDS_MIGRATION };
    return { ok: false, message: mapDbError(error, "Gagal menyimpan langganan notifikasi.") };
  }

  return { ok: true, id: inserted.id, message: "Notifikasi push diaktifkan di perangkat ini." };
}

/** Hapus langganan push berdasarkan endpoint (dipakai saat pengguna menonaktifkan). */
export async function removePushSubscription(endpoint: string): Promise<PushState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SESSION_EXPIRED };

  const clean = typeof endpoint === "string" ? endpoint.trim() : "";
  if (!clean || clean.length > 2048) return { ok: false, message: "Langganan tidak valid." };

  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("user_id", user.id)
    .eq("endpoint", clean);
  if (error) return { ok: false, message: mapDbError(error, "Gagal menonaktifkan notifikasi push.") };

  return { ok: true, message: "Notifikasi push dinonaktifkan di perangkat ini." };
}

/** Atur preferensi jenis notifikasi push untuk perangkat (endpoint) ini. */
export async function setPushCategoryPreference(
  endpoint: string,
  pref: PushKindPref,
  enabled: boolean,
): Promise<PushState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SESSION_EXPIRED };

  const clean = typeof endpoint === "string" ? endpoint.trim() : "";
  if (!clean || clean.length > 2048) return { ok: false, message: "Langganan tidak valid." };
  if (pref !== "budget" && pref !== "recurring") return { ok: false, message: "Preferensi tidak valid." };

  const patch = pref === "recurring" ? { recurring_enabled: enabled } : { budget_enabled: enabled };
  const { data: updated, error } = await supabase
    .from("push_subscriptions")
    .update(patch)
    .eq("user_id", user.id)
    .eq("endpoint", clean)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: mapDbError(error, "Gagal menyimpan preferensi notifikasi.") };
  if (!updated) return { ok: false, message: "Langganan perangkat tidak ditemukan." };
  return { ok: true };
}

/** Kirim notifikasi push uji ke semua perangkat milik pengguna yang berlangganan. */
export async function sendTestPush(): Promise<PushState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SESSION_EXPIRED };

  const vapid = getVapidConfigFromEnv();
  if (!vapid) return pushUnavailableMessage();

  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth, budget_enabled, recurring_enabled")
    .eq("user_id", user.id);
  if (error) {
    if (isMissingMigrationObject(error)) return { ok: false, message: NEEDS_MIGRATION };
    return { ok: false, message: mapDbError(error, "Gagal membaca langganan notifikasi.") };
  }
  const subscriptions = (data ?? []) as {
    id: string;
    user_id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
  }[];
  if (subscriptions.length === 0) {
    return { ok: false, message: "Belum ada perangkat yang mengaktifkan notifikasi push." };
  }

  const payload = buildTestPushPayload();
  let sent = 0;
  let failed = 0;
  let removed = 0;
  for (const sub of subscriptions) {
    const res = await sendWebPush(sub, payload, { vapid });
    if (res.ok) {
      sent += 1;
      continue;
    }
    failed += 1;
    if (res.gone) {
      await supabase.from("push_subscriptions").delete().eq("id", sub.id).eq("user_id", user.id);
      removed += 1;
    }
  }

  if (sent === 0) {
    return {
      ok: false,
      message:
        failed > 0
          ? "Gagal mengirim notifikasi tes. Perangkat mungkin menolak langganan lama — nonaktifkan lalu aktifkan ulang."
          : "Tidak ada notifikasi tes yang terkirim.",
    };
  }
  return {
    ok: true,
    message: `Notifikasi tes terkirim ke ${sent} perangkat${failed > 0 ? ` (${failed} gagal${removed > 0 ? `, ${removed} langganan dibersihkan` : ""})` : ""}.`,
  };
}
