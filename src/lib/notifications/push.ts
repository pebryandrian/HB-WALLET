/**
 * Helper Web Push yang aman dipakai di browser maupun server (tanpa import
 * Node): konversi kunci VAPID, validasi langganan, dan penyusun payload.
 * Implementasi enkripsi + VAPID ada di `web-push.ts` (khusus server).
 */

export const PUSH_VAPID_PUBLIC_KEY_ENV = "NEXT_PUBLIC_VAPID_PUBLIC_KEY";
export const PUSH_VAPID_PRIVATE_KEY_ENV = "VAPID_PRIVATE_KEY";
export const PUSH_VAPID_SUBJECT_ENV = "VAPID_SUBJECT";
export const DEFAULT_VAPID_SUBJECT = "mailto:admin@hbwallet.app";

/** Batas panjang judul/isi push (payload harus jauh di bawah 4 KB). */
export const PUSH_TITLE_MAX = 120;
export const PUSH_BODY_MAX = 300;

export type PushKindPref = "budget" | "recurring";

export interface PushPayload {
  title: string;
  body: string;
  /** Path internal relatif, mis. /budget atau /berulang. */
  url: string;
  /** Pengelompokan notifikasi di OS (key notifikasi). */
  tag: string;
  kind: string;
}

/** Decode base64url (tanpa padding) menjadi Uint8Array. */
export function base64UrlToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** True bila string terlihat seperti kunci publik VAPID P-256 (65 byte, base64url). */
export function isValidVapidPublicKey(value: string | null | undefined): value is string {
  if (!value || !/^[A-Za-z0-9_-]{80,120}$/.test(value)) return false;
  try {
    return base64UrlToUint8Array(value).length === 65;
  } catch {
    return false;
  }
}

/** Jenis notifikasi → preferensi perangkat yang mengaturnya. */
export function pushKindPref(kind: string): PushKindPref {
  return kind === "recurring_due" ? "recurring" : "budget";
}

/** True bila langganan perangkat ini masih ingin menerima jenis notifikasi tersebut. */
export function subscriptionAllowsKind(
  subscription: { budget_enabled?: boolean | null; recurring_enabled?: boolean | null },
  kind: string,
): boolean {
  // Pengingat catat harian diatur di preferensi akun (profiles.meta.notifPrefs),
  // bukan per perangkat: semua langganan menerimanya selama akun mengaktifkannya.
  if (kind === "daily_reminder") return true;
  if (pushKindPref(kind) === "recurring") return subscription.recurring_enabled !== false;
  return subscription.budget_enabled !== false;
}

/** Ringkas judul/isi agar payload push tetap kecil dan rapi di notifikasi OS. */
export function buildPushPayload(input: {
  kind: string;
  title: string;
  body: string | null | undefined;
  url: string;
  tag: string;
}): PushPayload {
  const title = input.title.trim().slice(0, PUSH_TITLE_MAX) || "HB Wallet";
  const body = (input.body ?? "").trim().slice(0, PUSH_BODY_MAX);
  const url = input.url.startsWith("/") && !input.url.startsWith("//") ? input.url : "/notifikasi";
  return { title, body, url, tag: input.tag.slice(0, 200), kind: input.kind };
}

/** Payload tes untuk tombol "Kirim notifikasi tes" di Pengaturan. */
export function buildTestPushPayload(now: Date = new Date()): PushPayload {
  const time = now.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  return {
    title: "HB Wallet — notifikasi tes",
    body: `Notifikasi push berfungsi di perangkat ini (${time}).`,
    url: "/notifikasi",
    tag: "push-test",
    kind: "push_test",
  };
}

/**
 * Host layanan push yang dikenal. Endpoint di luar daftar ini ditolak supaya
 * pengguna yang sudah login tidak bisa memakai server sebagai proxy untuk
 * mengirim POST ke host HTTPS sembarang (SSRF).
 */
const PUSH_SERVICE_HOSTS = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
  "android.googleapis.com",
];
const PUSH_SERVICE_SUFFIXES = [".push.apple.com", ".notify.windows.com", ".push.services.mozilla.com"];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return PUSH_SERVICE_HOSTS.includes(host) || PUSH_SERVICE_SUFFIXES.some((s) => host.endsWith(s));
  } catch {
    return false;
  }
}

/** Validasi bentuk langganan dari browser sebelum disimpan. */
export function normalizePushSubscription(input: {
  endpoint?: unknown;
  p256dh?: unknown;
  auth?: unknown;
}): { subscription: { endpoint: string; p256dh: string; auth: string } } | { error: string } {
  const endpoint = typeof input.endpoint === "string" ? input.endpoint.trim() : "";
  const p256dh = typeof input.p256dh === "string" ? input.p256dh.trim() : "";
  const auth = typeof input.auth === "string" ? input.auth.trim() : "";

  if (!endpoint || endpoint.length > 2048) return { error: "Endpoint langganan tidak valid." };
  if (!isAllowedPushEndpoint(endpoint)) return { error: "Endpoint langganan tidak dikenali atau bukan HTTPS." };
  if (!/^[A-Za-z0-9_-]{40,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,64}$/.test(auth)) {
    return { error: "Kunci langganan tidak valid." };
  }
  return { subscription: { endpoint, p256dh, auth } };
}

/** Deskripsi singkat dukungan push untuk pesan UI. */
export function pushSupportMessage(state: "unsupported" | "insecure" | "needs-production"): string {
  switch (state) {
    case "insecure":
      return "Notifikasi push butuh HTTPS atau localhost.";
    case "needs-production":
      return "Notifikasi push aktif setelah build produksi (npm run build lalu npm start) atau di domain HTTPS.";
    default:
      return "Browser ini belum mendukung notifikasi push.";
  }
}
