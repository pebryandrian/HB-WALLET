/**
 * Pengirim Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID) memakai WebCrypto
 * bawaan Node — tanpa dependency tambahan.
 *
 * Hanya dipakai di server (Server Action / Route Handler). Untuk menguji
 * tanpa jaringan, fungsi inti `encryptWebPushPayload` dan `createVapidHeaders`
 * diekspor terpisah.
 */

import {
  DEFAULT_VAPID_SUBJECT,
  PUSH_VAPID_PRIVATE_KEY_ENV,
  PUSH_VAPID_PUBLIC_KEY_ENV,
  PUSH_VAPID_SUBJECT_ENV,
  base64UrlToUint8Array,
  buildPushPayload,
  isAllowedPushEndpoint,
  isValidVapidPublicKey,
  uint8ArrayToBase64Url,
  type PushPayload,
} from "./push";

const encoder = new TextEncoder();

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Baris tabel `push_subscriptions` (untuk server actions & pengiriman). */
export interface PushSubscriptionRow extends PushSubscriptionRecord {
  id: string;
  user_id: string;
  budget_enabled: boolean;
  recurring_enabled: boolean;
  user_agent?: string | null;
  created_at?: string;
  last_used_at?: string | null;
}

export interface WebPushResponse {
  statusCode: number;
  ok: boolean;
  /** True bila endpoint sudah tidak aktif (404/410) dan langganan sebaiknya dihapus. */
  gone: boolean;
  error?: string;
}

const RECORD_SIZE = 4096;
const VAPID_TOKEN_TTL_SECONDS = 12 * 60 * 60;

/** Ambil konfigurasi VAPID dari environment; null bila belum lengkap/valid. */
export function getVapidConfigFromEnv(env: Record<string, string | undefined> = process.env): VapidConfig | null {
  const publicKey = env[PUSH_VAPID_PUBLIC_KEY_ENV];
  const privateKey = env[PUSH_VAPID_PRIVATE_KEY_ENV];
  if (!isValidVapidPublicKey(publicKey)) return null;
  if (!privateKey || !/^[A-Za-z0-9_-]{40,60}$/.test(privateKey)) return null;
  try {
    if (base64UrlToUint8Array(privateKey).length !== 32) return null;
  } catch {
    return null;
  }
  const subject =
    env[PUSH_VAPID_SUBJECT_ENV] && /^(mailto:|https:\/\/)/.test(env[PUSH_VAPID_SUBJECT_ENV])
      ? (env[PUSH_VAPID_SUBJECT_ENV] as string)
      : DEFAULT_VAPID_SUBJECT;
  return { publicKey: publicKey as string, privateKey, subject };
}

/** Generate pasangan kunci VAPID baru (P-256) dalam base64url. */
export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const jwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
  if (!jwk.d) throw new Error("Gagal mengekspor kunci VAPID");
  return { publicKey: uint8ArrayToBase64Url(publicRaw), privateKey: jwk.d };
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

async function hkdfSha256(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", toArrayBuffer(ikm), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: toArrayBuffer(salt), info: toArrayBuffer(info) },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

/**
 * Enkripsi payload menjadi body RFC 8291 (aes128gcm) untuk satu langganan.
 * `overrides` (salt & kunci ECDH server) hanya untuk pengujian deterministik.
 */
export async function encryptWebPushPayload(
  subscription: PushSubscriptionRecord,
  plaintext: Uint8Array,
  overrides?: { salt?: Uint8Array; serverKeyPair?: CryptoKeyPair },
): Promise<Uint8Array> {
  const uaPublic = base64UrlToUint8Array(subscription.p256dh);
  const authSecret = base64UrlToUint8Array(subscription.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) throw new Error("p256dh tidak valid");
  if (authSecret.length !== 16) throw new Error("auth tidak valid");

  const uaKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(uaPublic),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const serverPair =
    overrides?.serverKeyPair ??
    ((await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveBits",
    ])) as CryptoKeyPair);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", serverPair.publicKey));
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, serverPair.privateKey, 256),
  );

  // IKM = HKDF(salt = auth_secret, ikm = ecdh_secret, info = "WebPush: info\0" || ua_public || as_public, 32)
  const keyInfo = concatBytes(encoder.encode("WebPush: info\0"), uaPublic, asPublic);
  const ikm = await hkdfSha256(authSecret, ecdhSecret, keyInfo, 32);

  const salt = overrides?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  // WebCrypto HKDF sudah melakukan Expand (termasuk counter 0x01), jadi info
  // cukup "Content-Encoding: aes128gcm\0" / "Content-Encoding: nonce\0".
  const cek = await hkdfSha256(
    salt,
    ikm,
    concatBytes(encoder.encode("Content-Encoding: aes128gcm\0")),
    16,
  );
  const nonce = await hkdfSha256(
    salt,
    ikm,
    concatBytes(encoder.encode("Content-Encoding: nonce\0")),
    12,
  );

  const aesKey = await crypto.subtle.importKey("raw", toArrayBuffer(cek), "AES-GCM", false, ["encrypt"]);
  // Delimiter record terakhir 0x02; tanpa padding tambahan.
  const padded = concatBytes(plaintext, new Uint8Array([0x02]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: toArrayBuffer(nonce), tagLength: 128 },
      aesKey,
      toArrayBuffer(padded),
    ),
  );

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE, false);
  header[20] = asPublic.length;
  header.set(asPublic, 21);

  return concatBytes(header, ciphertext);
}

/**
 * Header `Authorization: vapid t=..., k=...` untuk endpoint push (RFC 8292).
 * Signature ECDSA P-256 WebCrypto sudah berbentuk r||s (JWS), jadi langsung
 * di-base64url.
 */
export async function createVapidHeaders(
  endpoint: string,
  vapid: VapidConfig,
  now: Date = new Date(),
): Promise<Record<string, string>> {
  const audience = new URL(endpoint).origin;
  const header = { typ: "JWT", alg: "ES256" };
  const claims = {
    aud: audience,
    exp: Math.floor(now.getTime() / 1000) + VAPID_TOKEN_TTL_SECONDS,
    sub: vapid.subject,
  };
  const signingInput = `${uint8ArrayToBase64Url(encoder.encode(JSON.stringify(header)))}.${uint8ArrayToBase64Url(
    encoder.encode(JSON.stringify(claims)),
  )}`;

  const publicRaw = base64UrlToUint8Array(vapid.publicKey);
  const jwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    d: vapid.privateKey,
    x: uint8ArrayToBase64Url(publicRaw.slice(1, 33)),
    y: uint8ArrayToBase64Url(publicRaw.slice(33, 65)),
  };
  const signingKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      signingKey,
      toArrayBuffer(encoder.encode(signingInput)),
    ),
  );
  const token = `${signingInput}.${uint8ArrayToBase64Url(signature)}`;
  return {
    Authorization: `vapid t=${token}, k=${vapid.publicKey}`,
  };
}

/**
 * Kirim satu notifikasi push. Tidak pernah melempar error jaringan: hasil
 * dikembalikan sebagai `{ ok, statusCode, gone }` supaya pemanggil bisa
 * menghapus langganan kedaluwarsa tanpa menggagalkan proses lain.
 */
export async function sendWebPush(
  subscription: PushSubscriptionRecord,
  payload: PushPayload,
  options: {
    vapid: VapidConfig;
    ttlSeconds?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
    now?: Date;
    fetchImpl?: typeof fetch;
    /** Lewati cek host (hanya untuk pengujian). */
    skipHostCheck?: boolean;
  },
): Promise<WebPushResponse> {
  if (!options.skipHostCheck && !isAllowedPushEndpoint(subscription.endpoint)) {
    return { statusCode: 0, ok: false, gone: false, error: "endpoint not allowed" };
  }
  try {
    const body = await encryptWebPushPayload(subscription, encoder.encode(JSON.stringify(payload)));
    const vapidHeaders = await createVapidHeaders(subscription.endpoint, options.vapid, options.now ?? new Date());
    const headers: Record<string, string> = {
      ...vapidHeaders,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(Math.max(0, Math.min(86_400, Math.round(options.ttlSeconds ?? 3600)))),
      Urgency: options.urgency ?? "normal",
    };
    const doFetch = options.fetchImpl ?? fetch;
    const res = await doFetch(subscription.endpoint, {
      method: "POST",
      headers,
      body: toArrayBuffer(body),
    });
    // Buang body respons supaya koneksi bisa ditutup rapi.
    try {
      await res.arrayBuffer();
    } catch {
      // abaikan
    }
    return {
      statusCode: res.status,
      ok: res.ok,
      gone: res.status === 404 || res.status === 410,
    };
  } catch (error) {
    return {
      statusCode: 0,
      ok: false,
      gone: false,
      error: error instanceof Error ? error.message : "push failed",
    };
  }
}

/** Susun payload push dari data notifikasi in-app. */
export function pushPayloadFromNotification(input: {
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
