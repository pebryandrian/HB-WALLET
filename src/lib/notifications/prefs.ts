/**
 * Preferensi notifikasi tingkat akun (berlaku di semua perangkat).
 *
 * Disimpan di `profiles.meta.notifPrefs` JSONB supaya tidak membutuhkan
 * migrasi baru dan tetap bisa dibaca/ditulis bersama meta lain (mis. tema).
 * Semua field opsional saat dibaca: data lama tanpa `notifPrefs` memakai
 * default `{ budget: true, daily: false }`.
 */

export const NOTIFICATION_PREFS_META_KEY = "notifPrefs";

export interface NotificationPrefs {
  budget: boolean;
  daily: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  budget: true,
  daily: false,
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Baca preferensi notifikasi dari `profiles.meta`, dengan fallback default. */
export function resolveNotificationPrefs(meta: unknown): NotificationPrefs {
  const prefs = asRecord(asRecord(meta)?.[NOTIFICATION_PREFS_META_KEY]);
  return {
    budget: typeof prefs?.budget === "boolean" ? prefs.budget : DEFAULT_NOTIFICATION_PREFS.budget,
    daily: typeof prefs?.daily === "boolean" ? prefs.daily : DEFAULT_NOTIFICATION_PREFS.daily,
  };
}

/** Gabungkan preferensi notifikasi ke `profiles.meta` tanpa menghapus kunci lain. */
export function mergeNotificationPrefsMeta(
  meta: unknown,
  prefs: NotificationPrefs,
): Record<string, unknown> {
  return {
    ...(asRecord(meta) ?? {}),
    [NOTIFICATION_PREFS_META_KEY]: { budget: prefs.budget, daily: prefs.daily },
  };
}
