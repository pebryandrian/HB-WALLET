"use server";

import { getCurrentUser } from "@/lib/auth/session";
import { isMissingMigrationObject, mapDbError } from "@/lib/errors";
import {
  buildTestPushPayload,
  normalizePushSubscription,
} from "@/lib/notifications/push";
import {
  getNativePushConfigFromEnv,
  isNativePlatformConfigured,
  nativePushPayloadFromNotification,
  normalizeNativePushToken,
  sendNativePush,
  type NativePushConfig,
  type NativePushPlatform,
} from "@/lib/notifications/native-push";
import { getVapidConfigFromEnv, sendWebPush } from "@/lib/notifications/web-push";

export type PushState = { ok?: boolean; message?: string; id?: string } | undefined;

const SESSION_EXPIRED = "Sesi habis. Muat ulang halaman lalu coba lagi.";
const NEEDS_MIGRATION =
  "Fitur notifikasi push belum aktif. Terapkan migrasi 0011 di Supabase terlebih dahulu.";
const NEEDS_NATIVE_MIGRATION =
  "Fitur notifikasi push native belum aktif. Terapkan migrasi 0013 di Supabase terlebih dahulu.";

function pushUnavailableMessage(): PushState {
  return {
    ok: false,
    message:
      "Pengiriman push belum dikonfigurasi di server (butuh kunci VAPID untuk web, atau FCM/APNs untuk aplikasi native).",
  };
}

function nativePushUnavailableMessage(platform: NativePushPlatform): PushState {
  return {
    ok: false,
    message:
      platform === "android"
        ? "Push native Android belum dikonfigurasi di server (butuh FCM_SERVICE_ACCOUNT_JSON)."
        : "Push native iOS belum dikonfigurasi di server (butuh APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY).",
  };
}

/**
 * Simpan/perbarui langganan Web Push perangkat ini untuk pengguna yang sedang masuk.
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

/**
 * Simpan/perbarui token push native perangkat ini (Android FCM / iOS APNs).
 * Token unik: perangkat yang sama mendaftar ulang mengarah ke pengguna
 * sekarang. Hanya menerima saat kredensial platform tersebut sudah tersedia.
 */
export async function saveNativePushToken(input: {
  platform: "android" | "ios";
  token: string;
  userAgent?: string;
}): Promise<PushState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SESSION_EXPIRED };

  const normalized = normalizeNativePushToken(input);
  if ("error" in normalized) return { ok: false, message: normalized.error };
  const { token, platform } = normalized.token;

  const native = getNativePushConfigFromEnv();
  if (!isNativePlatformConfigured(native, platform)) {
    return nativePushUnavailableMessage(platform);
  }

  const { data: existing, error: lookupError } = await supabase
    .from("native_push_tokens")
    .select("id, user_id")
    .eq("token", token)
    .maybeSingle();
  if (lookupError) {
    if (isMissingMigrationObject(lookupError)) return { ok: false, message: NEEDS_NATIVE_MIGRATION };
    return { ok: false, message: mapDbError(lookupError, "Gagal menyimpan token notifikasi.") };
  }

  if (existing) {
    const { data: updated, error } = await supabase
      .from("native_push_tokens")
      .update({
        user_id: user.id,
        platform,
        user_agent: (input.userAgent ?? "").slice(0, 300) || null,
      })
      .eq("token", token)
      .select("id")
      .maybeSingle();
    if (error) return { ok: false, message: mapDbError(error, "Gagal menyimpan token notifikasi.") };
    if (updated?.id) {
      return { ok: true, id: updated.id, message: "Notifikasi push diaktifkan di perangkat ini." };
    }
    return { ok: false, message: "Token perangkat ini terdaftar di akun lain. Nonaktifkan notifikasi lalu aktifkan lagi." };
  }

  const { data: inserted, error } = await supabase
    .from("native_push_tokens")
    .insert({
      user_id: user.id,
      platform,
      token,
      user_agent: (input.userAgent ?? "").slice(0, 300) || null,
    })
    .select("id")
    .single();
  if (error) {
    if (isMissingMigrationObject(error)) return { ok: false, message: NEEDS_NATIVE_MIGRATION };
    return { ok: false, message: mapDbError(error, "Gagal menyimpan token notifikasi.") };
  }

  return { ok: true, id: inserted.id, message: "Notifikasi push diaktifkan di perangkat ini." };
}

/** Hapus token push native milik pengguna (dipakai saat menonaktifkan). */
export async function removeNativePushToken(token: string): Promise<PushState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SESSION_EXPIRED };

  const clean = typeof token === "string" ? token.trim() : "";
  if (!clean || clean.length > 4096) return { ok: false, message: "Token tidak valid." };

  const { error } = await supabase
    .from("native_push_tokens")
    .delete()
    .eq("user_id", user.id)
    .eq("token", clean);
  if (error) return { ok: false, message: mapDbError(error, "Gagal menonaktifkan notifikasi push.") };

  return { ok: true, message: "Notifikasi push dinonaktifkan di perangkat ini." };
}

/** Kirim notifikasi push uji ke semua perangkat milik pengguna (Web Push + native). */
export async function sendTestPush(): Promise<PushState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SESSION_EXPIRED };

  const vapid = getVapidConfigFromEnv();
  const native: NativePushConfig = getNativePushConfigFromEnv();
  const hasNative = Boolean(native.fcm || native.apns);
  if (!vapid && !hasNative) return pushUnavailableMessage();

  const subscriptions: {
    id: string;
    user_id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
  }[] = [];
  if (vapid) {
    const { data, error } = await supabase
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .eq("user_id", user.id);
    if (error) {
      if (isMissingMigrationObject(error)) return { ok: false, message: NEEDS_MIGRATION };
      return { ok: false, message: mapDbError(error, "Gagal membaca langganan notifikasi.") };
    }
    subscriptions.push(...((data ?? []) as typeof subscriptions));
  }

  const tokens: { id: string; user_id: string; platform: NativePushPlatform; token: string }[] = [];
  if (hasNative) {
    const { data, error } = await supabase
      .from("native_push_tokens")
      .select("id, user_id, platform, token")
      .eq("user_id", user.id);
    if (!error) tokens.push(...((data ?? []) as typeof tokens));
  }

  if (subscriptions.length === 0 && tokens.length === 0) {
    return { ok: false, message: "Belum ada perangkat yang mengaktifkan notifikasi push." };
  }

  const payload = buildTestPushPayload();
  const nativePayload = nativePushPayloadFromNotification({
    kind: payload.kind,
    title: payload.title,
    body: payload.body,
    url: payload.url,
    tag: payload.tag,
  });
  let sent = 0;
  let failed = 0;
  let removed = 0;

  for (const sub of subscriptions) {
    if (!vapid) break;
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

  for (const row of tokens) {
    if (!isNativePlatformConfigured(native, row.platform)) continue;
    const res = await sendNativePush(row.platform, row.token, nativePayload, native);
    if (res.ok) {
      sent += 1;
      continue;
    }
    failed += 1;
    if (res.gone) {
      await supabase.from("native_push_tokens").delete().eq("id", row.id).eq("user_id", user.id);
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
