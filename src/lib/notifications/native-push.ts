/**
 * Push native (FCM HTTP v1 untuk Android, APNs untuk iOS) — khusus server.
 *
 * Kredensial dibaca dari environment:
 * - Android (FCM): `FCM_SERVICE_ACCOUNT_JSON` (isi file service account
 *   Firebase, JSON mentah atau base64).
 * - iOS (APNs): `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY` (isi file
 *   `.p8`), `APNS_BUNDLE_ID` (default `app.hbwallet.mobile`), dan opsional
 *   `APNS_HOST` (`api.sandbox.push.apple.com` untuk build debug).
 *
 * Tanpa kredensial, fungsi-fungsi di sini tidak melakukan apa-apa (null /
 * dilewati) sehingga Web Push tetap berjalan seperti biasa.
 */

import { NATIVE_APP_ID } from "@/lib/native/platform";
import {
  buildPushPayload,
  uint8ArrayToBase64Url,
  type PushPayload,
} from "@/lib/notifications/push";

export const FCM_SERVICE_ACCOUNT_ENV = "FCM_SERVICE_ACCOUNT_JSON";
export const APNS_KEY_ID_ENV = "APNS_KEY_ID";
export const APNS_TEAM_ID_ENV = "APNS_TEAM_ID";
export const APNS_PRIVATE_KEY_ENV = "APNS_PRIVATE_KEY";
export const APNS_BUNDLE_ID_ENV = "APNS_BUNDLE_ID";
export const APNS_HOST_ENV = "APNS_HOST";

/** Channel notifikasi Android; harus sama dengan `strings.xml` & manifest. */
export const NATIVE_ANDROID_CHANNEL_ID = "hb_wallet_default";

/** Host APNs yang diizinkan (mencegah SSRF lewat env yang salah isi). */
const APNS_PRODUCTION_HOST = "api.push.apple.com";
const APNS_SANDBOX_HOST = "api.sandbox.push.apple.com";

export type NativePushPlatform = "android" | "ios";

export interface FcmConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}

export interface ApnsConfig {
  keyId: string;
  teamId: string;
  privateKey: string;
  bundleId: string;
  host: string;
}

export interface NativePushConfig {
  fcm: FcmConfig | null;
  apns: ApnsConfig | null;
}

export interface NativeSendResult {
  statusCode: number;
  ok: boolean;
  /** True bila token sudah tidak berlaku dan barisnya sebaiknya dihapus. */
  gone: boolean;
  error?: string;
}

export interface ApnsTransportRequest {
  host: string;
  path: string;
  headers: Record<string, string>;
  body: string;
}

export interface ApnsTransportResponse {
  status: number;
  body: string;
}

export type ApnsTransport = (request: ApnsTransportRequest) => Promise<ApnsTransportResponse>;

export interface NativeSendOptions {
  fetchImpl?: typeof fetch;
  apnsTransport?: ApnsTransport;
  now?: Date;
}

const encoder = new TextEncoder();

/** URL publik situs untuk aset gambar di payload push (FCM butuh URL absolut). */
function publicSiteUrl(env: Record<string, string | undefined> = process.env): string {
  const raw = (env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  return /^https:\/\//.test(raw) ? raw : "https://hb-wallet-phi.vercel.app";
}

function envString(env: Record<string, string | undefined>, key: string): string {
  return (env[key] ?? "").trim();
}

/** Ubah PEM ("-----BEGIN PRIVATE KEY-----") menjadi DER ArrayBuffer. */
function pemToArrayBuffer(pem: string): ArrayBuffer {
  const normalized = pem.replace(/\\n/g, "\n").trim();
  const body = normalized
    .replace(/-----BEGIN [^-]+-----/g, "")
    .replace(/-----END [^-]+-----/g, "")
    .replace(/\s+/g, "");
  if (!body) throw new Error("kunci privat kosong");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function base64UrlEncodeJson(value: unknown): string {
  return uint8ArrayToBase64Url(encoder.encode(JSON.stringify(value)));
}

function parseFcmServiceAccount(raw: string): FcmConfig | null {
  if (!raw) return null;
  let text = raw;
  if (!text.startsWith("{")) {
    // Izinkan juga isi file service account yang di-base64 (satu baris).
    try {
      const decoded = atob(text.replace(/\s+/g, ""));
      if (decoded.trim().startsWith("{")) text = decoded;
    } catch {
      return null;
    }
  }
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const projectId = typeof parsed.project_id === "string" ? parsed.project_id.trim() : "";
    const clientEmail = typeof parsed.client_email === "string" ? parsed.client_email.trim() : "";
    const privateKey = typeof parsed.private_key === "string" ? parsed.private_key.trim() : "";
    if (!projectId || !clientEmail || !privateKey.includes("PRIVATE KEY")) return null;
    const tokenUri =
      typeof parsed.token_uri === "string" && parsed.token_uri.startsWith("https://")
        ? parsed.token_uri
        : "https://oauth2.googleapis.com/token";
    return { projectId, clientEmail, privateKey, tokenUri };
  } catch {
    return null;
  }
}

function parseApnsConfig(env: Record<string, string | undefined>): ApnsConfig | null {
  const keyId = envString(env, APNS_KEY_ID_ENV);
  const teamId = envString(env, APNS_TEAM_ID_ENV);
  const rawKey = envString(env, APNS_PRIVATE_KEY_ENV).replace(/\\n/g, "\n");
  if (!keyId || !teamId || !rawKey.includes("PRIVATE KEY")) return null;
  const bundleId = envString(env, APNS_BUNDLE_ID_ENV) || NATIVE_APP_ID;
  const requestedHost = envString(env, APNS_HOST_ENV).replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const host = [APNS_PRODUCTION_HOST, APNS_SANDBOX_HOST].includes(requestedHost)
    ? requestedHost
    : APNS_PRODUCTION_HOST;
  return { keyId, teamId, privateKey: rawKey, bundleId, host };
}

/** Baca konfigurasi push native dari environment; field kosong = belum aktif. */
export function getNativePushConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): NativePushConfig {
  return {
    fcm: parseFcmServiceAccount(envString(env, FCM_SERVICE_ACCOUNT_ENV)),
    apns: parseApnsConfig(env),
  };
}

export function isNativePlatformConfigured(
  config: NativePushConfig,
  platform: NativePushPlatform,
): boolean {
  return platform === "android" ? Boolean(config.fcm) : Boolean(config.apns);
}

export function hasAnyNativePushConfig(config: NativePushConfig): boolean {
  return Boolean(config.fcm || config.apns);
}

// ---------------------------------------------------------------------------
// Validasi token dari perangkat
// ---------------------------------------------------------------------------

/**
 * Validasi token native sebelum disimpan. Token FCM berupa string panjang
 * alfanumerik (boleh `:`/`-`), token APNs berupa heksadesimal dari plugin.
 */
export function normalizeNativePushToken(input: {
  token?: unknown;
  platform?: unknown;
}):
  | { token: { token: string; platform: NativePushPlatform } }
  | { error: string } {
  const platform = input.platform;
  if (platform !== "android" && platform !== "ios") {
    return { error: "Platform perangkat tidak valid." };
  }
  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (!token || token.length > 4096) return { error: "Token notifikasi tidak valid." };
  if (platform === "android") {
    if (!/^[A-Za-z0-9_:\-]{16,4096}$/.test(token)) {
      return { error: "Token notifikasi Android tidak valid." };
    }
  } else if (!/^[A-Fa-f0-9]{32,400}$/.test(token)) {
    return { error: "Token notifikasi iOS tidak valid." };
  }
  return { token: { token, platform } };
}

// ---------------------------------------------------------------------------
// FCM HTTP v1
// ---------------------------------------------------------------------------

interface CachedFcmToken {
  key: string;
  token: string;
  expiresAtMs: number;
}

let fcmTokenCache: CachedFcmToken | null = null;

/** Hanya untuk pengujian: lupakan access token FCM yang di-cache. */
export function resetNativePushTokenCache(): void {
  fcmTokenCache = null;
}

function fcmCacheKey(config: FcmConfig): string {
  return `${config.clientEmail}|${config.projectId}|${config.tokenUri}|${config.privateKey.slice(-32)}`;
}

/** Buat JWT service account (RS256) untuk menukar access token OAuth2 FCM. */
export async function createFcmAssertion(
  config: FcmConfig,
  now: Date = new Date(),
): Promise<string> {
  const nowSec = Math.floor(now.getTime() / 1000);
  const header = base64UrlEncodeJson({ alg: "RS256", typ: "JWT" });
  const claims = base64UrlEncodeJson({
    iss: config.clientEmail,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: config.tokenUri,
    iat: nowSec,
    exp: nowSec + 3600,
  });
  const signingInput = `${header}.${claims}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(config.privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(signingInput)),
  );
  return `${signingInput}.${uint8ArrayToBase64Url(signature)}`;
}

/** Tukar JWT service account menjadi access token FCM (di-cache di memori). */
export async function getFcmAccessToken(
  config: FcmConfig,
  options: { fetchImpl?: typeof fetch; now?: Date } = {},
): Promise<string> {
  const now = options.now ?? new Date();
  const key = fcmCacheKey(config);
  if (fcmTokenCache && fcmTokenCache.key === key && fcmTokenCache.expiresAtMs > now.getTime() + 60_000) {
    return fcmTokenCache.token;
  }
  const assertion = await createFcmAssertion(config, now);
  const res = await (options.fetchImpl ?? fetch)(config.tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
  });
  if (!res.ok) {
    try {
      await res.text();
    } catch {
      // abaikan
    }
    throw new Error(`fcm auth ${res.status}`);
  }
  const data = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
  if (typeof data.access_token !== "string" || !data.access_token) {
    throw new Error("fcm access token missing");
  }
  const expiresIn = typeof data.expires_in === "number" && data.expires_in > 0 ? data.expires_in : 3600;
  fcmTokenCache = {
    key,
    token: data.access_token,
    expiresAtMs: now.getTime() + expiresIn * 1000,
  };
  return data.access_token;
}

/**
 * Kirim satu notifikasi lewat FCM HTTP v1 ke token perangkat Android.
 * Tidak pernah melempar error jaringan; hasil dikembalikan sebagai status.
 */
export async function sendFcmPush(
  token: string,
  payload: PushPayload,
  config: FcmConfig,
  options: NativeSendOptions = {},
): Promise<NativeSendResult> {
  try {
    const accessToken = await getFcmAccessToken(config, options);
    const doFetch = options.fetchImpl ?? fetch;
    const message = {
      token,
      notification: { title: payload.title, body: payload.body },
      data: { url: payload.url, tag: payload.tag, kind: payload.kind },
      android: {
        priority: "HIGH",
        notification: {
          channel_id: NATIVE_ANDROID_CHANNEL_ID,
          sound: "default",
          // Small icon status bar = siluet putih (ic_stat_hb); gambar besar = logo berwarna.
          icon: "ic_stat_hb",
          image: `${publicSiteUrl()}/icons/notification-192.png`,
        },
      },
    };
    const res = await doFetch(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/messages:send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message }),
      },
    );

    let errorCode = "";
    let errorStatus = "";
    if (!res.ok) {
      try {
        const body = (await res.json()) as {
          error?: { status?: unknown; details?: Array<{ errorCode?: unknown }> };
        };
        if (typeof body.error?.status === "string") errorStatus = body.error.status;
        if (Array.isArray(body.error?.details)) {
          for (const detail of body.error.details) {
            if (detail && typeof detail.errorCode === "string") errorCode = detail.errorCode;
          }
        }
      } catch {
        // body bukan JSON
      }
    } else {
      try {
        await res.text();
      } catch {
        // abaikan
      }
    }

    const gone =
      res.status === 404 ||
      errorCode === "UNREGISTERED" ||
      errorCode === "INVALID_ARGUMENT" ||
      errorStatus === "NOT_FOUND";
    return {
      statusCode: res.status,
      ok: res.ok,
      gone,
      error: res.ok ? undefined : errorCode || errorStatus || `fcm ${res.status}`,
    };
  } catch (error) {
    return {
      statusCode: 0,
      ok: false,
      gone: false,
      error: error instanceof Error ? error.message : "fcm failed",
    };
  }
}

// ---------------------------------------------------------------------------
// APNs (HTTP/2 + token JWT ES256)
// ---------------------------------------------------------------------------

/** Transport default APNs memakai `node:http2` (APNs mewajibkan HTTP/2). */
export const defaultApnsTransport: ApnsTransport = async (request) => {
  const http2 = await import("node:http2");
  return new Promise<ApnsTransportResponse>((resolve, reject) => {
    const client = http2.connect(`https://${request.host}`);
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      try {
        client.close();
      } catch {
        // abaikan
      }
      fn();
    };
    client.on("error", (error) => finish(() => reject(error)));
    let stream: ReturnType<typeof client.request>;
    try {
      stream = client.request({
        ":method": "POST",
        ":path": request.path,
        ...request.headers,
      });
    } catch (error) {
      finish(() => reject(error));
      return;
    }
    let status = 0;
    let body = "";
    stream.setEncoding("utf8");
    stream.on("response", (headers) => {
      status = Number(headers[":status"]) || 0;
    });
    stream.on("data", (chunk: string) => {
      body += chunk;
    });
    stream.on("end", () => finish(() => resolve({ status, body })));
    stream.on("error", (error) => finish(() => reject(error)));
    stream.end(request.body);
  });
};

/** Buat JWT APNs (ES256) dari kunci `.p8`. */
export async function createApnsJwt(
  config: ApnsConfig,
  now: Date = new Date(),
): Promise<string> {
  const nowSec = Math.floor(now.getTime() / 1000);
  const header = base64UrlEncodeJson({ alg: "ES256", kid: config.keyId });
  const claims = base64UrlEncodeJson({ iss: config.teamId, iat: nowSec });
  const signingInput = `${header}.${claims}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(config.privateKey),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  // WebCrypto menghasilkan signature r||s (JWS ES256), bukan DER.
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(signingInput)),
  );
  return `${signingInput}.${uint8ArrayToBase64Url(signature)}`;
}

/** True bila respons APNs berarti token perangkat sudah tidak berlaku. */
function apnsReasonIsGone(status: number, body: string): boolean {
  if (status === 410) return true;
  if (status !== 400) return false;
  try {
    const parsed = JSON.parse(body) as { reason?: unknown };
    const reason = typeof parsed.reason === "string" ? parsed.reason : "";
    return ["BadDeviceToken", "Unregistered", "DeviceTokenNotForTopic", "ExpiredToken"].includes(reason);
  } catch {
    return false;
  }
}

/**
 * Kirim satu notifikasi lewat APNs ke token perangkat iOS. Tidak pernah
 * melempar error jaringan; transport bisa diganti di pengujian.
 */
export async function sendApnsPush(
  token: string,
  payload: PushPayload,
  config: ApnsConfig,
  options: NativeSendOptions = {},
): Promise<NativeSendResult> {
  try {
    const jwt = await createApnsJwt(config, options.now ?? new Date());
    const body = JSON.stringify({
      aps: {
        alert: { title: payload.title, body: payload.body },
        sound: "default",
      },
      url: payload.url,
      tag: payload.tag,
      kind: payload.kind,
    });
    const transport = options.apnsTransport ?? defaultApnsTransport;
    const response = await transport({
      host: config.host,
      path: `/3/device/${encodeURIComponent(token)}`,
      headers: {
        authorization: `bearer ${jwt}`,
        "apns-topic": config.bundleId,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "content-type": "application/json",
      },
      body,
    });
    let reason = "";
    if (response.status !== 200) {
      try {
        const parsed = JSON.parse(response.body) as { reason?: unknown };
        if (typeof parsed.reason === "string") reason = parsed.reason;
      } catch {
        // body bukan JSON
      }
    }
    return {
      statusCode: response.status,
      ok: response.status === 200,
      gone: apnsReasonIsGone(response.status, response.body),
      error: response.status === 200 ? undefined : reason || `apns ${response.status}`,
    };
  } catch (error) {
    return {
      statusCode: 0,
      ok: false,
      gone: false,
      error: error instanceof Error ? error.message : "apns failed",
    };
  }
}

/** Kirim push native sesuai platform perangkat. */
export async function sendNativePush(
  platform: NativePushPlatform,
  token: string,
  payload: PushPayload,
  config: NativePushConfig,
  options: NativeSendOptions = {},
): Promise<NativeSendResult> {
  if (platform === "android") {
    if (!config.fcm) return { statusCode: 0, ok: false, gone: false, error: "fcm not configured" };
    return sendFcmPush(token, payload, config.fcm, options);
  }
  if (!config.apns) return { statusCode: 0, ok: false, gone: false, error: "apns not configured" };
  return sendApnsPush(token, payload, config.apns, options);
}

/** Susun payload push native dari data notifikasi in-app (sama dengan Web Push). */
export function nativePushPayloadFromNotification(input: {
  kind: string;
  title: string;
  body: string | null | undefined;
  url: string;
  tag: string;
}): PushPayload {
  return buildPushPayload({
    kind: input.kind,
    title: input.title,
    body: input.body,
    url: input.url,
    tag: input.tag,
  });
}
