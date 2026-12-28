import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "99999999-9999-4999-8999-999999999999";

const state = vi.hoisted(() => ({ current: null as null | { userId: string | null; supabase: unknown } }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import {
  base64UrlToUint8Array,
  buildPushPayload,
  buildTestPushPayload,
  isAllowedPushEndpoint,
  isValidVapidPublicKey,
  normalizePushSubscription,
  pushKindPref,
  pushSupportMessage,
  subscriptionAllowsKind,
  uint8ArrayToBase64Url,
} from "@/lib/notifications/push";
import {
  createVapidHeaders,
  encryptWebPushPayload,
  generateVapidKeys,
  getVapidConfigFromEnv,
  sendWebPush,
  type PushSubscriptionRecord,
  type VapidConfig,
} from "@/lib/notifications/web-push";
import { sendPushForNotifications } from "@/lib/notifications/generate";
import {
  removePushSubscription,
  savePushSubscription,
  sendTestPush,
  setPushCategoryPreference,
} from "@/lib/notifications/push-actions";

const enc = new TextEncoder();

// ---------------------------------------------------------------------------
// RFC 8291 §5 test vector
// ---------------------------------------------------------------------------
const VECTOR = {
  plaintext: "When I grow up, I want to be a watermelon",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  uaPrivate: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  body:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml" +
    "mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT" +
    "pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

async function importEcdhKeyPair(publicRaw: string, privateD: string): Promise<CryptoKeyPair> {
  const pub = base64UrlToUint8Array(publicRaw);
  const publicKey = await crypto.subtle.importKey(
    "raw",
    pub,
    { name: "ECDH", namedCurve: "P-256" },
    true,
    [],
  );
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      d: privateD,
      x: uint8ArrayToBase64Url(pub.slice(1, 33)),
      y: uint8ArrayToBase64Url(pub.slice(33, 65)),
    },
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  return { publicKey, privateKey };
}

async function makeUserAgentSubscription(): Promise<{ record: PushSubscriptionRecord; privateKey: CryptoKey; publicRaw: Uint8Array }> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const authBytes = crypto.getRandomValues(new Uint8Array(16));
  return {
    privateKey: pair.privateKey,
    publicRaw,
    record: {
      endpoint: "https://fcm.googleapis.com/fcm/send/send/abc",
      p256dh: uint8ArrayToBase64Url(publicRaw),
      auth: uint8ArrayToBase64Url(authBytes),
    },
  };
}

function setEnv(vapid: { publicKey: string; privateKey: string } | null) {
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", vapid?.publicKey ?? "");
  vi.stubEnv("VAPID_PRIVATE_KEY", vapid?.privateKey ?? "");
  vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");
}

beforeEach(() => {
  state.current = null;
  vi.unstubAllEnvs();
});

describe("Web Push encryption (RFC 8291)", () => {
  it("reproduces the RFC 8291 appendix A test vector", async () => {
    const sender = await importEcdhKeyPair(VECTOR.asPublic, VECTOR.asPrivate);
    const body = await encryptWebPushPayload(
      { endpoint: "https://push.example.net/push/x", p256dh: VECTOR.uaPublic, auth: VECTOR.auth },
      enc.encode(VECTOR.plaintext),
      { salt: base64UrlToUint8Array(VECTOR.salt), serverKeyPair: sender },
    );
    expect(uint8ArrayToBase64Url(body)).toBe(VECTOR.body);
  });

  it("produces a body the user agent can decrypt back to the original JSON payload (round trip)", async () => {
    const ua = await makeUserAgentSubscription();
    const payload = JSON.stringify({ title: "Halo", body: "Tes push", url: "/notifikasi" });
    const body = await encryptWebPushPayload(ua.record, enc.encode(payload));

    // Parse aes128gcm header: salt(16) | rs(4) | idlen(1) | as_public(65) | ciphertext
    expect(body.length).toBeGreaterThan(86 + 16);
    const salt = body.slice(0, 16);
    const rs = new DataView(body.buffer, body.byteOffset + 16, 4).getUint32(0, false);
    expect(rs).toBe(4096);
    const idlen = body[20];
    expect(idlen).toBe(65);
    const asPublic = body.slice(21, 21 + idlen);
    const ciphertext = body.slice(21 + idlen);
    expect(asPublic[0]).toBe(0x04);

    // Receiver side decryption (mirrors src/lib/notifications/web-push.ts)
    const ab = (bytes: Uint8Array): ArrayBuffer => {
      const copy = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(copy).set(bytes);
      return copy;
    };
    const asKey = await crypto.subtle.importKey("raw", ab(asPublic), { name: "ECDH", namedCurve: "P-256" }, false, []);
    const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, ua.privateKey, 256));
    const hkdf = async (s: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) => {
      const key = await crypto.subtle.importKey("raw", ab(ikm), "HKDF", false, ["deriveBits"]);
      return new Uint8Array(
        await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: ab(s), info: ab(info) }, key, len * 8),
      );
    };
    const concat = (...parts: Uint8Array[]) => {
      const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let o = 0;
      for (const p of parts) {
        out.set(p, o);
        o += p.length;
      }
      return out;
    };
    const authSecret = base64UrlToUint8Array(ua.record.auth);
    const ikm = await hkdf(authSecret, ecdh, concat(enc.encode("WebPush: info\0"), ua.publicRaw, asPublic), 32);
    const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
    const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
    const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, ciphertext));
    expect(plain[plain.length - 1]).toBe(0x02);
    expect(new TextDecoder().decode(plain.slice(0, -1))).toBe(payload);
  });

  it("rejects malformed subscription keys", async () => {
    await expect(
      encryptWebPushPayload({ endpoint: "https://x.test", p256dh: "abc", auth: VECTOR.auth }, enc.encode("x")),
    ).rejects.toThrow();
    await expect(
      encryptWebPushPayload({ endpoint: "https://x.test", p256dh: VECTOR.uaPublic, auth: "c2hvcnQ" }, enc.encode("x")),
    ).rejects.toThrow(/auth/i);
  });
});

describe("VAPID", () => {
  async function verifyVapidToken(endpoint: string, vapid: VapidConfig, now: Date) {
    const headers = await createVapidHeaders(endpoint, vapid, now);
    const match = /^vapid t=([^,]+), k=(.+)$/.exec(headers.Authorization);
    expect(match).not.toBeNull();
    const token = match![1];
    const k = match![2];
    expect(k).toBe(vapid.publicKey);
    const [h, c, s] = token.split(".");
    const header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(h)));
    const claims = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(c)));
    const publicKey = await crypto.subtle.importKey(
      "raw",
      base64UrlToUint8Array(vapid.publicKey),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      base64UrlToUint8Array(s),
      enc.encode(`${h}.${c}`),
    );
    return { header, claims, valid };
  }

  it("generates valid key pairs, signs ES256 tokens with the right audience/expiry, and verifies", async () => {
    const keys = await generateVapidKeys();
    expect(isValidVapidPublicKey(keys.publicKey)).toBe(true);
    expect(base64UrlToUint8Array(keys.privateKey)).toHaveLength(32);
    expect(base64UrlToUint8Array(keys.publicKey)).toHaveLength(65);

    const vapid: VapidConfig = { ...keys, subject: "mailto:test@example.com" };
    const now = new Date("2026-12-27T10:00:00Z");
    const { header, claims, valid } = await verifyVapidToken("https://fcm.googleapis.com/fcm/send/abc", vapid, now);
    expect(header).toEqual({ typ: "JWT", alg: "ES256" });
    expect(claims.aud).toBe("https://fcm.googleapis.com");
    expect(claims.sub).toBe("mailto:test@example.com");
    expect(claims.exp).toBe(Math.floor(now.getTime() / 1000) + 12 * 60 * 60);
    expect(valid).toBe(true);
  });

  it("reads VAPID config from env only when complete and valid", async () => {
    const keys = await generateVapidKeys();
    expect(getVapidConfigFromEnv({})).toBeNull();
    expect(getVapidConfigFromEnv({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey })).toBeNull();
    expect(
      getVapidConfigFromEnv({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: "invalid", VAPID_PRIVATE_KEY: keys.privateKey }),
    ).toBeNull();
    expect(
      getVapidConfigFromEnv({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: "short" }),
    ).toBeNull();
    expect(
      getVapidConfigFromEnv({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey }),
    ).toEqual({ publicKey: keys.publicKey, privateKey: keys.privateKey, subject: "mailto:admin@hbwallet.app" });
    expect(
      getVapidConfigFromEnv({
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey,
        VAPID_PRIVATE_KEY: keys.privateKey,
        VAPID_SUBJECT: "https://example.com",
      })?.subject,
    ).toBe("https://example.com");
    expect(
      getVapidConfigFromEnv({
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey,
        VAPID_PRIVATE_KEY: keys.privateKey,
        VAPID_SUBJECT: "not-a-subject",
      })?.subject,
    ).toBe("mailto:admin@hbwallet.app");
  });
});

describe("sendWebPush", () => {
  it("POSTs an encrypted aes128gcm request with VAPID auth and TTL", async () => {
    const vapid = { ...(await generateVapidKeys()), subject: "mailto:test@example.com" };
    const ua = await makeUserAgentSubscription();
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(null, { status: 201 });
    }) as typeof fetch;

    const payload = buildPushPayload({ kind: "budget_threshold", title: "Budget makan 80%", body: "Sisa dikit", url: "/budget", tag: "budget:1" });
    const res = await sendWebPush(ua.record, payload, { vapid, ttlSeconds: 120, urgency: "high", fetchImpl });
    expect(res).toEqual({ statusCode: 201, ok: true, gone: false });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(ua.record.endpoint);
    expect(calls[0].init.method).toBe("POST");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["Content-Encoding"]).toBe("aes128gcm");
    expect(headers["Content-Type"]).toBe("application/octet-stream");
    expect(headers.TTL).toBe("120");
    expect(headers.Urgency).toBe("high");
    expect(headers.Authorization).toMatch(/^vapid t=.+, k=.+$/);
    expect(calls[0].init.body).toBeInstanceOf(ArrayBuffer);
  });

  it("flags 404/410 as gone, other failures as non-gone, and never throws", async () => {
    const vapid = { ...(await generateVapidKeys()), subject: "mailto:test@example.com" };
    const ua = await makeUserAgentSubscription();
    const payload = buildTestPushPayload();
    const respond = (status: number) =>
      (async () => new Response(null, { status })) as unknown as typeof fetch;

    expect(await sendWebPush(ua.record, payload, { vapid, fetchImpl: respond(410) })).toEqual({
      statusCode: 410,
      ok: false,
      gone: true,
    });
    expect(await sendWebPush(ua.record, payload, { vapid, fetchImpl: respond(404) })).toMatchObject({ gone: true });
    expect(await sendWebPush(ua.record, payload, { vapid, fetchImpl: respond(500) })).toMatchObject({ ok: false, gone: false });
    const throwing = (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    const netRes = await sendWebPush(ua.record, payload, { vapid, fetchImpl: throwing });
    expect(netRes.ok).toBe(false);
    expect(netRes.gone).toBe(false);
    expect(netRes.error).toMatch(/network down/);
  });
});

describe("push payload helpers", () => {
  it("validates VAPID public keys and normalizes subscriptions", () => {
    expect(isValidVapidPublicKey(null)).toBe(false);
    expect(isValidVapidPublicKey("abc")).toBe(false);
    expect(normalizePushSubscription({ endpoint: "http://fcm.googleapis.com/x", p256dh: VECTOR.uaPublic, auth: VECTOR.auth })).toEqual({
      error: expect.stringMatching(/HTTPS/i),
    });
    // Unknown hosts are rejected to prevent SSRF through the push sender.
    expect(normalizePushSubscription({ endpoint: "https://evil.test/x", p256dh: VECTOR.uaPublic, auth: VECTOR.auth })).toEqual({
      error: expect.stringMatching(/tidak dikenali/i),
    });
    expect(normalizePushSubscription({ endpoint: "https://fcm.googleapis.com/x", p256dh: "short", auth: VECTOR.auth })).toEqual({
      error: expect.stringMatching(/Kunci/i),
    });
    expect(normalizePushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: VECTOR.uaPublic, auth: VECTOR.auth })).toEqual({
      subscription: { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: VECTOR.uaPublic, auth: VECTOR.auth },
    });
    expect(isAllowedPushEndpoint("https://web.push.apple.com/QG9vZA")).toBe(true);
    expect(isAllowedPushEndpoint("https://wns2-par02p.notify.windows.com/w/?token=abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com.evil.test/x")).toBe(false);
  });

  it("clamps payload fields, keeps only relative URLs, and builds the test payload", () => {
    const payload = buildPushPayload({
      kind: "budget_threshold",
      title: "x".repeat(500),
      body: "y".repeat(500),
      url: "https://evil.test",
      tag: "t".repeat(500),
    });
    expect(payload.title).toHaveLength(120);
    expect(payload.body).toHaveLength(300);
    expect(payload.url).toBe("/notifikasi");
    expect(payload.tag).toHaveLength(200);
    const relative = buildPushPayload({ kind: "k", title: "T", body: null, url: "/budget?month=2026-12-01", tag: "tag" });
    expect(relative).toEqual({ kind: "k", title: "T", body: "", url: "/budget?month=2026-12-01", tag: "tag" });
    expect(buildTestPushPayload(new Date("2026-12-27T10:05:00Z"))).toMatchObject({ tag: "push-test", url: "/notifikasi" });
  });

  it("maps notification kinds to device preferences", () => {
    expect(pushKindPref("budget_threshold")).toBe("budget");
    expect(pushKindPref("recurring_due")).toBe("recurring");
    const sub = { budget_enabled: true, recurring_enabled: false };
    expect(subscriptionAllowsKind(sub, "budget_threshold")).toBe(true);
    expect(subscriptionAllowsKind(sub, "recurring_due")).toBe(false);
    expect(subscriptionAllowsKind({}, "recurring_due")).toBe(true);
    expect(subscriptionAllowsKind({ budget_enabled: null }, "budget_threshold")).toBe(true);
    // Daily reminder follows the account pref, never the per-device budget toggle.
    expect(pushKindPref("daily_reminder")).toBe("budget");
    expect(subscriptionAllowsKind({ budget_enabled: false, recurring_enabled: false }, "daily_reminder")).toBe(true);
    expect(pushSupportMessage("insecure")).toMatch(/HTTPS/);
    expect(pushSupportMessage("needs-production")).toMatch(/build produksi/);
    expect(pushSupportMessage("unsupported")).toMatch(/belum mendukung/);
  });
});

describe("sendPushForNotifications", () => {
  async function subscriptionRow(id: string, userId: string, overrides: Record<string, unknown> = {}) {
    const ua = await makeUserAgentSubscription();
    return {
      id,
      user_id: userId,
      endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
      p256dh: ua.record.p256dh,
      auth: ua.record.auth,
      budget_enabled: true,
      recurring_enabled: true,
      ...overrides,
    };
  }

  it("sends only to subscriptions that allow the kind, and removes gone ones", async () => {
    const vapid = { ...(await generateVapidKeys()), subject: "mailto:test@example.com" };
    const tables: Record<string, Row[]> = {
      push_subscriptions: [
        await subscriptionRow("s1", USER_ID),
        await subscriptionRow("s2", USER_ID, { budget_enabled: false }),
        await subscriptionRow("s3", USER_ID),
        await subscriptionRow("s4", OTHER_ID),
      ],
    };
    const fake = createFakeSupabase(tables);
    const urls: string[] = [];
    const fetchImpl = (async (url: string | URL | Request) => {
      urls.push(String(url));
      // s3 endpoint is gone.
        // s3 endpoint is gone.
      return new Response(null, { status: String(url).endsWith("/s3") ? 410 : 201 });
    }) as typeof fetch;

    const res = await sendPushForNotifications(
      fake.supabase as never,
      USER_ID,
      [{ kind: "budget_threshold", title: "Budget 80%", body: "Sisa dikit", url: "/budget", tag: "budget:1" }],
      { vapid, fetchImpl },
    );
    expect(res).toEqual({ sent: 1, failed: 1, removed: 1 });
    expect(urls.sort()).toEqual([
      "https://fcm.googleapis.com/fcm/send/s1",
      "https://fcm.googleapis.com/fcm/send/s3",
    ]);
    expect(fake.tables.push_subscriptions.map((s) => s.id)).toEqual(["s1", "s2", "s4"]);
  });

  it("does nothing without VAPID config or subscriptions, and tolerates query failures", async () => {
    const vapid = { ...(await generateVapidKeys()), subject: "mailto:test@example.com" };
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const empty = createFakeSupabase({ push_subscriptions: [] });
    expect(
      await sendPushForNotifications(empty.supabase as never, USER_ID, [{ kind: "budget_threshold", title: "T", body: "b", url: "/budget", tag: "t" }], { vapid, fetchImpl }),
    ).toEqual({ sent: 0, failed: 0, removed: 0 });
    expect(
      await sendPushForNotifications(empty.supabase as never, USER_ID, [{ kind: "budget_threshold", title: "T", body: "b", url: "/budget", tag: "t" }], { vapid: null, fetchImpl }),
    ).toEqual({ sent: 0, failed: 0, removed: 0 });
    expect(fetchImpl).not.toHaveBeenCalled();

    // Query error → no throw, zero counts.
    const broken = createFakeSupabase({}, { errors: [] });
    (broken.supabase as unknown as { from: () => unknown }).from = () => ({
      select: () => ({ eq: async () => ({ data: null, error: { code: "PGRST205", message: "missing table" } }) }),
    });
    expect(
      await sendPushForNotifications(
        broken.supabase as never,
        USER_ID,
        [{ kind: "budget_threshold", title: "T", body: "b", url: "/budget", tag: "t" }],
        { vapid, fetchImpl },
      ),
    ).toEqual({ sent: 0, failed: 0, removed: 0 });
  });
});

describe("push actions", () => {
  function setup(tables: Record<string, Row[]> = {}, userId: string | null = USER_ID) {
    const fake = createFakeSupabase(tables);
    state.current = { userId, supabase: fake.supabase };
    return fake;
  }

  it("saves a new subscription, updates an existing one, and rejects invalid endpoints", async () => {
    const keys = await generateVapidKeys();
    setEnv(keys);
    const fake = setup({ push_subscriptions: [] });

    expect(
      (await savePushSubscription({ endpoint: "http://insecure.test", p256dh: VECTOR.uaPublic, auth: VECTOR.auth }))?.ok,
    ).toBe(false);

    const saved = await savePushSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/dev1",
      p256dh: VECTOR.uaPublic,
      auth: VECTOR.auth,
      userAgent: "TestBrowser/1.0",
    });
    expect(saved).toMatchObject({ ok: true, id: expect.any(String) });
    expect(fake.tables.push_subscriptions).toHaveLength(1);
    expect(fake.tables.push_subscriptions[0]).toMatchObject({
      user_id: USER_ID,
      endpoint: "https://fcm.googleapis.com/fcm/send/dev1",
      p256dh: VECTOR.uaPublic,
      auth: VECTOR.auth,
      user_agent: "TestBrowser/1.0",
      budget_enabled: true,
      recurring_enabled: true,
    });

    // Same endpoint again → update, not duplicate.
    const again = await savePushSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/dev1",
      p256dh: VECTOR.uaPublic,
      auth: VECTOR.auth,
    });
    expect(again?.ok).toBe(true);
    expect(fake.tables.push_subscriptions).toHaveLength(1);
  });

  it("fails gracefully when VAPID is not configured or migration 0011 is missing", async () => {
    setup({ push_subscriptions: [] });
    setEnv(null);
    const res = await savePushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/dev1", p256dh: VECTOR.uaPublic, auth: VECTOR.auth });
    expect(res?.ok).toBe(false);
    expect(res?.message).toMatch(/belum dikonfigurasi/i);

    const keys = await generateVapidKeys();
    setEnv(keys);
    // Simulate PGRST205 (table missing) on the lookup select.
    const broken = createFakeSupabase({}, { errors: [] });
    (broken.supabase as unknown as { from: () => unknown }).from = () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: { code: "PGRST205", message: "Could not find the table" } }),
        }),
      }),
    });
    state.current = { userId: USER_ID, supabase: broken.supabase };
    const missing = await savePushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/dev1", p256dh: VECTOR.uaPublic, auth: VECTOR.auth });
    expect(missing?.message).toMatch(/migrasi 0011/i);
  });

  it("updates category preferences and removes subscriptions only for the owner", async () => {
    const keys = await generateVapidKeys();
    setEnv(keys);
    const fake = setup({
      push_subscriptions: [
        { id: "p1", user_id: USER_ID, endpoint: "https://fcm.googleapis.com/fcm/send/dev1", p256dh: VECTOR.uaPublic, auth: VECTOR.auth, budget_enabled: true, recurring_enabled: true },
        { id: "p2", user_id: OTHER_ID, endpoint: "https://fcm.googleapis.com/fcm/send/dev2", p256dh: VECTOR.uaPublic, auth: VECTOR.auth, budget_enabled: true, recurring_enabled: true },
      ],
    });

    expect((await setPushCategoryPreference("https://fcm.googleapis.com/fcm/send/dev1", "budget", false))?.ok).toBe(true);
    expect(fake.tables.push_subscriptions[0]).toMatchObject({ budget_enabled: false, recurring_enabled: true });
    expect((await setPushCategoryPreference("https://fcm.googleapis.com/fcm/send/dev2", "budget", false))?.ok).toBe(false);
    expect(fake.tables.push_subscriptions[1].budget_enabled).toBe(true);
    expect((await setPushCategoryPreference("https://fcm.googleapis.com/fcm/send/dev1", "other" as never, true))?.ok).toBe(false);

    // Removing someone else's endpoint does nothing.
    expect((await removePushSubscription("https://fcm.googleapis.com/fcm/send/dev2"))?.ok).toBe(true);
    expect(fake.tables.push_subscriptions.map((s) => s.id)).toEqual(["p1", "p2"]);
    expect((await removePushSubscription("https://fcm.googleapis.com/fcm/send/dev1"))?.ok).toBe(true);
    expect(fake.tables.push_subscriptions.map((s) => s.id)).toEqual(["p2"]);
  });

  it("sends a test push to the caller's devices and cleans up gone subscriptions", async () => {
    const keys = await generateVapidKeys();
    setEnv(keys);
    const ua1 = await makeUserAgentSubscription();
    const ua2 = await makeUserAgentSubscription();
    setup({
      push_subscriptions: [
        { id: "p1", user_id: USER_ID, endpoint: "https://fcm.googleapis.com/fcm/send/dev1", p256dh: ua1.record.p256dh, auth: ua1.record.auth, budget_enabled: true, recurring_enabled: true },
        { id: "p2", user_id: OTHER_ID, endpoint: "https://fcm.googleapis.com/fcm/send/dev2", p256dh: ua2.record.p256dh, auth: ua2.record.auth, budget_enabled: true, recurring_enabled: true },
      ],
    });
    // Real network is not available in unit tests; stub global fetch.
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 201 }));
    const res = await sendTestPush();
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/terkirim ke 1 perangkat/i);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toBe("https://fcm.googleapis.com/fcm/send/dev1");
    fetchSpy.mockRestore();

    // No subscriptions → clear message (empty table).
    state.current = { userId: OTHER_ID, supabase: createFakeSupabase({ push_subscriptions: [] }).supabase };
    const none = await sendTestPush();
    expect(none?.ok).toBe(false);
    expect(none?.message).toMatch(/belum ada perangkat/i);
  });

  it("requires a session and handles missing VAPID in test push", async () => {
    setEnv(null);
    setup({ push_subscriptions: [] }, null);
    expect((await savePushSubscription({ endpoint: "https://x.test/a", p256dh: VECTOR.uaPublic, auth: VECTOR.auth }))?.message).toMatch(/sesi habis/i);
    expect((await removePushSubscription("https://x.test/a"))?.message).toMatch(/sesi habis/i);
    expect((await setPushCategoryPreference("https://x.test/a", "budget", true))?.message).toMatch(/sesi habis/i);
    expect((await sendTestPush())?.message).toMatch(/sesi habis/i);

    state.current = { userId: USER_ID, supabase: createFakeSupabase({ push_subscriptions: [] }).supabase };
    expect((await sendTestPush())?.message).toMatch(/belum dikonfigurasi/i);
  });
});
