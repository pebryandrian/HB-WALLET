import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  APNS_KEY_ID_ENV,
  APNS_PRIVATE_KEY_ENV,
  APNS_TEAM_ID_ENV,
  FCM_SERVICE_ACCOUNT_ENV,
  NATIVE_ANDROID_CHANNEL_ID,
  createApnsJwt,
  createFcmAssertion,
  getFcmAccessToken,
  getNativePushConfigFromEnv,
  hasAnyNativePushConfig,
  nativePushPayloadFromNotification,
  normalizeNativePushToken,
  resetNativePushTokenCache,
  sendApnsPush,
  sendFcmPush,
  sendNativePush,
  type ApnsConfig,
  type FcmConfig,
} from "@/lib/notifications/native-push";
import { sendPushForNotifications } from "@/lib/notifications/generate";
import {
  removeNativePushToken,
  saveNativePushToken,
  sendTestPush,
} from "@/lib/notifications/push-actions";
import { base64UrlToUint8Array } from "@/lib/notifications/push";

function toPem(label: string, der: ArrayBuffer): string {
  const bytes = new Uint8Array(der);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  const b64 = btoa(binary);
  const lines = b64.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\\n${lines.join("\\n")}\\n-----END ${label}-----`;
}

async function generateRsaServiceAccount(): Promise<{
  config: FcmConfig;
  rawJson: string;
  publicKey: CryptoKey;
}> {
  const pair = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  const privateKey = toPem("PRIVATE KEY", pkcs8);
  const config: FcmConfig = {
    projectId: "hb-wallet-test",
    clientEmail: "push@hb-wallet-test.iam.gserviceaccount.com",
    privateKey,
    tokenUri: "https://oauth2.googleapis.com/token",
  };
  const rawJson = JSON.stringify({
    type: "service_account",
    project_id: config.projectId,
    client_email: config.clientEmail,
    private_key: privateKey,
    token_uri: config.tokenUri,
  });
  return { config, rawJson, publicKey: pair.publicKey };
}

async function generateApnsKey(): Promise<{ config: ApnsConfig; privateKeyPem: string; publicKey: CryptoKey }> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  const privateKeyPem = toPem("PRIVATE KEY", pkcs8);
  return {
    privateKeyPem,
    publicKey: pair.publicKey,
    config: {
      keyId: "ABC123DEFG",
      teamId: "TEAM123456",
      privateKey: privateKeyPem,
      bundleId: "app.hbwallet.mobile",
      host: "api.push.apple.com",
    },
  };
}

function decodeJwtPart(part: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(part))) as Record<string, unknown>;
}

const payload = { title: "Budget 80%", body: "Sisa dikit", url: "/budget", tag: "budget:1", kind: "budget_threshold" };

beforeEach(() => {
  state.current = null;
  resetNativePushTokenCache();
  vi.unstubAllEnvs();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("native push config", () => {
  it("returns null configs when nothing is configured", () => {
    const config = getNativePushConfigFromEnv({});
    expect(config).toEqual({ fcm: null, apns: null });
    expect(hasAnyNativePushConfig(config)).toBe(false);
  });

  it("parses the FCM service account from raw JSON or base64 and APNs credentials", async () => {
    const fcm = await generateRsaServiceAccount();
    const apns = await generateApnsKey();
    const fromJson = getNativePushConfigFromEnv({ [FCM_SERVICE_ACCOUNT_ENV]: fcm.rawJson });
    expect(fromJson.fcm).toMatchObject({
      projectId: "hb-wallet-test",
      clientEmail: "push@hb-wallet-test.iam.gserviceaccount.com",
      tokenUri: "https://oauth2.googleapis.com/token",
    });
    const b64 = Buffer.from(fcm.rawJson, "utf8").toString("base64");
    expect(getNativePushConfigFromEnv({ [FCM_SERVICE_ACCOUNT_ENV]: b64 }).fcm?.projectId).toBe("hb-wallet-test");

    const withApns = getNativePushConfigFromEnv({
      [APNS_KEY_ID_ENV]: apns.config.keyId,
      [APNS_TEAM_ID_ENV]: apns.config.teamId,
      [APNS_PRIVATE_KEY_ENV]: apns.privateKeyPem,
      APNS_HOST: "https://api.sandbox.push.apple.com/",
    });
    expect(withApns.apns).toMatchObject({
      keyId: "ABC123DEFG",
      teamId: "TEAM123456",
      bundleId: "app.hbwallet.mobile",
      host: "api.sandbox.push.apple.com",
    });
    // Host asing diabaikan (anti-SSRF) → kembali ke host produksi APNs.
    const evil = getNativePushConfigFromEnv({
      [APNS_KEY_ID_ENV]: "K",
      [APNS_TEAM_ID_ENV]: "T",
      [APNS_PRIVATE_KEY_ENV]: apns.privateKeyPem,
      APNS_HOST: "https://evil.test",
    });
    expect(evil.apns?.host).toBe("api.push.apple.com");
  });

  it("rejects malformed credentials and tokens", () => {
    const bad = getNativePushConfigFromEnv({ [FCM_SERVICE_ACCOUNT_ENV]: "{bukan json" });
    expect(bad.fcm).toBeNull();
    expect(getNativePushConfigFromEnv({ [FCM_SERVICE_ACCOUNT_ENV]: JSON.stringify({ project_id: "x" }) }).fcm).toBeNull();
    expect(normalizeNativePushToken({ platform: "android", token: "short" })).toMatchObject({ error: expect.any(String) });
    expect(normalizeNativePushToken({ platform: "ios", token: "zzzz" })).toMatchObject({ error: expect.any(String) });
    expect(normalizeNativePushToken({ platform: "web", token: "a".repeat(40) })).toMatchObject({ error: expect.any(String) });
    expect(normalizeNativePushToken({ platform: "android", token: "fcm-token_1234567890:APA91b" })).toEqual({
      token: { platform: "android", token: "fcm-token_1234567890:APA91b" },
    });
    expect(normalizeNativePushToken({ platform: "ios", token: "AB".repeat(32) })).toEqual({
      token: { platform: "ios", token: "AB".repeat(32) },
    });
  });
});

describe("FCM HTTP v1 sender", () => {
  it("signs an RS256 service-account assertion verifiable with its public key", async () => {
    const { config, publicKey } = await generateRsaServiceAccount();
    const assertion = await createFcmAssertion(config, new Date("2026-12-28T00:00:00.000Z"));
    const [headerPart, claimsPart, sigPart] = assertion.split(".");
    expect(decodeJwtPart(headerPart)).toMatchObject({ alg: "RS256", typ: "JWT" });
    expect(decodeJwtPart(claimsPart)).toMatchObject({
      iss: config.clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: config.tokenUri,
      iat: 1798416000,
      exp: 1798419600,
    });
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      base64UrlToUint8Array(sigPart),
      new TextEncoder().encode(`${headerPart}.${claimsPart}`),
    );
    expect(ok).toBe(true);
  });

  it("exchanges the assertion for a cached access token and sends a v1 message", async () => {
    const { config } = await generateRsaServiceAccount();
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      if (String(url) === config.tokenUri) {
        return new Response(JSON.stringify({ access_token: "ya29.test", expires_in: 3600 }), { status: 200 });
      }
      return new Response(JSON.stringify({ name: "projects/hb-wallet-test/messages/1" }), { status: 200 });
    }) as typeof fetch;

    const now = new Date("2026-12-28T00:00:00.000Z");
    const token1 = await getFcmAccessToken(config, { fetchImpl, now });
    const token2 = await getFcmAccessToken(config, { fetchImpl, now });
    expect(token1).toBe("ya29.test");
    expect(token2).toBe("ya29.test");
    expect(calls.filter((c) => c.url === config.tokenUri)).toHaveLength(1);
    const tokenBody = String(calls[0].init?.body);
    expect(tokenBody).toContain("grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer");

    const res = await sendFcmPush("fcm-token_1234567890", payload, config, { fetchImpl, now });
    expect(res).toMatchObject({ ok: true, statusCode: 200, gone: false });
    const sendCall = calls.find((c) => c.url.includes("/messages:send"))!;
    expect(sendCall.url).toBe("https://fcm.googleapis.com/v1/projects/hb-wallet-test/messages:send");
    const headers = sendCall.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer ya29.test");
    const body = JSON.parse(String(sendCall.init?.body));
    expect(body.message).toMatchObject({
      token: "fcm-token_1234567890",
      notification: { title: "Budget 80%", body: "Sisa dikit" },
      data: { url: "/budget", tag: "budget:1", kind: "budget_threshold" },
      android: {
        priority: "HIGH",
        notification: {
          channel_id: NATIVE_ANDROID_CHANNEL_ID,
          sound: "default",
          icon: "ic_stat_hb",
          image: expect.stringMatching(/^https:\/\/.+\/icons\/notification-192\.png$/),
        },
      },
    });
  });

  it("flags unregistered tokens as gone and never throws on network errors", async () => {
    const { config } = await generateRsaServiceAccount();
    const tokenFetch = (async () => new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }), { status: 200 })) as typeof fetch;
    const unregistered = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url) === config.tokenUri) return tokenFetch(url, init);
      return new Response(
        JSON.stringify({
          error: {
            code: 404,
            status: "NOT_FOUND",
            details: [{ errorCode: "UNREGISTERED" }],
          },
        }),
        { status: 404 },
      );
    }) as typeof fetch;
    const gone = await sendFcmPush("fcm-token_1234567890", payload, config, { fetchImpl: unregistered });
    expect(gone).toMatchObject({ ok: false, gone: true, statusCode: 404 });

    const transient = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url) === config.tokenUri) return tokenFetch(url, init);
      return new Response(JSON.stringify({ error: { status: "UNAVAILABLE" } }), { status: 503 });
    }) as typeof fetch;
    const retry = await sendFcmPush("fcm-token_1234567890", payload, config, { fetchImpl: transient });
    expect(retry).toMatchObject({ ok: false, gone: false, statusCode: 503 });

    const offline = (async (url: string | URL | Request) => {
      if (String(url).includes("/token")) throw new Error("no network");
      return new Response(null, { status: 200 });
    }) as typeof fetch;
    resetNativePushTokenCache();
    const offlineConfig = { ...config, tokenUri: "https://oauth2.googleapis.com/token?offline=1" };
    const failed = await sendFcmPush("fcm-token_1234567890", payload, offlineConfig, { fetchImpl: offline });
    expect(failed.ok).toBe(false);
    expect(failed.gone).toBe(false);
    // Mid-flight network failure on the send call is also reported, not thrown.
    const sendFails = (async (url: string | URL | Request) => {
      if (String(url).includes("/token")) {
        return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }), { status: 200 });
      }
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    resetNativePushTokenCache();
    const sendFailed = await sendFcmPush("fcm-token_1234567890", payload, config, { fetchImpl: sendFails });
    expect(sendFailed.ok).toBe(false);
    expect(sendFailed.gone).toBe(false);
  });
});

describe("APNs sender", () => {
  it("signs an ES256 provider token verifiable with its public key", async () => {
    const apns = await generateApnsKey();
    const jwt = await createApnsJwt(apns.config, new Date("2026-12-28T00:00:00.000Z"));
    const [headerPart, claimsPart, sigPart] = jwt.split(".");
    expect(decodeJwtPart(headerPart)).toMatchObject({ alg: "ES256", kid: "ABC123DEFG" });
    expect(decodeJwtPart(claimsPart)).toEqual({ iss: "TEAM123456", iat: 1798416000 });
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      apns.publicKey,
      base64UrlToUint8Array(sigPart),
      new TextEncoder().encode(`${headerPart}.${claimsPart}`),
    );
    expect(ok).toBe(true);
  });

  it("sends the alert payload over the injected HTTP/2 transport and maps gone responses", async () => {
    const apns = await generateApnsKey();
    const requests: Array<{ host: string; path: string; headers: Record<string, string>; body: string }> = [];
    const transport = async (req: { host: string; path: string; headers: Record<string, string>; body: string }) => {
      requests.push(req);
      return { status: 200, body: "" };
    };
    const res = await sendApnsPush("AB".repeat(32), payload, apns.config, {
      apnsTransport: transport,
      now: new Date("2026-12-28T00:00:00.000Z"),
    });
    expect(res).toMatchObject({ ok: true, statusCode: 200, gone: false });
    const req = requests[0];
    expect(req.host).toBe("api.push.apple.com");
    expect(req.path).toBe(`/3/device/${"AB".repeat(32)}`);
    expect(req.headers["apns-topic"]).toBe("app.hbwallet.mobile");
    expect(req.headers["apns-push-type"]).toBe("alert");
    expect(req.headers.authorization).toMatch(/^bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    const body = JSON.parse(req.body);
    expect(body).toEqual({
      aps: { alert: { title: "Budget 80%", body: "Sisa dikit" }, sound: "default" },
      url: "/budget",
      tag: "budget:1",
      kind: "budget_threshold",
    });

    const gone = await sendApnsPush("AB".repeat(32), payload, apns.config, {
      apnsTransport: async () => ({ status: 410, body: JSON.stringify({ reason: "Unregistered", timestamp: 1 }) }),
    });
    expect(gone).toMatchObject({ ok: false, gone: true, statusCode: 410 });
    const badToken = await sendApnsPush("AB".repeat(32), payload, apns.config, {
      apnsTransport: async () => ({ status: 400, body: JSON.stringify({ reason: "BadDeviceToken" }) }),
    });
    expect(badToken).toMatchObject({ ok: false, gone: true });
    const transient = await sendApnsPush("AB".repeat(32), payload, apns.config, {
      apnsTransport: async () => ({ status: 429, body: JSON.stringify({ reason: "TooManyRequests" }) }),
    });
    expect(transient).toMatchObject({ ok: false, gone: false, statusCode: 429 });
    const threw = await sendApnsPush("AB".repeat(32), payload, apns.config, {
      apnsTransport: async () => {
        throw new Error("socket hang up");
      },
    });
    expect(threw.ok).toBe(false);
    expect(threw.error).toContain("socket");
  });

  it("sendNativePush routes by platform and reports unconfigured platforms", async () => {
    const apns = await generateApnsKey();
    const config = { fcm: null, apns: apns.config };
    const res = await sendNativePush("android", "fcm-token_1234567890", payload, config);
    expect(res).toMatchObject({ ok: false, gone: false, error: "fcm not configured" });
    const ios = await sendNativePush("ios", "AB".repeat(32), payload, config, {
      apnsTransport: async () => ({ status: 200, body: "" }),
    });
    expect(ios.ok).toBe(true);
    expect(nativePushPayloadFromNotification({ ...payload, title: " " })).toMatchObject({ title: "HB Wallet" });
  });
});

describe("native push tokens & delivery", () => {
  function setup(tables: Record<string, Row[]> = {}, userId: string | null = USER_ID) {
    const fake = createFakeSupabase(tables);
    state.current = { userId, supabase: fake.supabase };
    return fake;
  }

  it("saves, updates, and removes native tokens only for the owner and configured platform", async () => {
    const fcm = await generateRsaServiceAccount();
    vi.stubEnv(FCM_SERVICE_ACCOUNT_ENV, fcm.rawJson);
    const fake = setup({ native_push_tokens: [] });

    // iOS not configured yet → clear message, no row saved.
    const iosUnconfigured = await saveNativePushToken({ platform: "ios", token: "AB".repeat(32) });
    expect(iosUnconfigured?.ok).toBe(false);
    expect(iosUnconfigured?.message).toMatch(/APNS/i);

    const saved = await saveNativePushToken({
      platform: "android",
      token: "fcm-token_1234567890",
      userAgent: "HBWallet/1.0",
    });
    expect(saved).toMatchObject({ ok: true, id: expect.any(String) });
    expect(fake.tables.native_push_tokens).toHaveLength(1);
    expect(fake.tables.native_push_tokens[0]).toMatchObject({
      user_id: USER_ID,
      platform: "android",
      token: "fcm-token_1234567890",
      user_agent: "HBWallet/1.0",
    });

    const again = await saveNativePushToken({ platform: "android", token: "fcm-token_1234567890" });
    expect(again?.ok).toBe(true);
    expect(fake.tables.native_push_tokens).toHaveLength(1);

    // Another user's token cannot be removed by this user.
    fake.tables.native_push_tokens.push({
      id: "other",
      user_id: OTHER_ID,
      platform: "android",
      token: "fcm-token_other_1234567890",
    });
    expect((await removeNativePushToken("fcm-token_other_1234567890"))?.ok).toBe(true);
    expect(fake.tables.native_push_tokens.map((t) => t.id)).toContain("other");
    expect((await removeNativePushToken("fcm-token_1234567890"))?.ok).toBe(true);
    expect(fake.tables.native_push_tokens.map((t) => t.token)).toEqual(["fcm-token_other_1234567890"]);
  });

  it("fails gracefully without a session or when migration 0013 is missing", async () => {
    setup({ native_push_tokens: [] }, null);
    expect((await saveNativePushToken({ platform: "android", token: "fcm-token_1234567890" }))?.message).toMatch(/sesi habis/i);
    expect((await removeNativePushToken("fcm-token_1234567890"))?.message).toMatch(/sesi habis/i);

    const fcm = await generateRsaServiceAccount();
    vi.stubEnv(FCM_SERVICE_ACCOUNT_ENV, fcm.rawJson);
    const broken = createFakeSupabase({}, { errors: [] });
    (broken.supabase as unknown as { from: () => unknown }).from = () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: { code: "PGRST205", message: "Could not find the table" } }),
        }),
      }),
    });
    state.current = { userId: USER_ID, supabase: broken.supabase };
    const missing = await saveNativePushToken({ platform: "android", token: "fcm-token_1234567890" });
    expect(missing?.message).toMatch(/migrasi 0013/i);
  });

  it("sendPushForNotifications also delivers to native tokens and prunes gone ones", async () => {
    const fcm = await generateRsaServiceAccount();
    const apns = await generateApnsKey();
    const config = getNativePushConfigFromEnv({
      [FCM_SERVICE_ACCOUNT_ENV]: fcm.rawJson,
      [APNS_KEY_ID_ENV]: apns.config.keyId,
      [APNS_TEAM_ID_ENV]: apns.config.teamId,
      [APNS_PRIVATE_KEY_ENV]: apns.privateKeyPem,
    });
    const fake = createFakeSupabase({
      push_subscriptions: [],
      native_push_tokens: [
        { id: "t1", user_id: USER_ID, platform: "android", token: "fcm-token_ok_1234567890" },
        { id: "t2", user_id: USER_ID, platform: "android", token: "fcm-token_gone_1234567890" },
        { id: "t3", user_id: USER_ID, platform: "ios", token: "AB".repeat(32) },
        { id: "t4", user_id: OTHER_ID, platform: "android", token: "fcm-token_other_1234567890" },
      ],
    });
    const fcmCalls: string[] = [];
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url) === config.fcm!.tokenUri) {
        return new Response(JSON.stringify({ access_token: "ya29.native", expires_in: 3600 }), { status: 200 });
      }
      const body = JSON.parse(String(init?.body));
      fcmCalls.push(body.message.token);
      if (body.message.token.includes("gone")) {
        return new Response(
          JSON.stringify({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }),
          { status: 404 },
        );
      }
      return new Response(JSON.stringify({ name: "ok" }), { status: 200 });
    }) as typeof fetch;
    const apnsCalls: string[] = [];
    const apnsTransport = async (req: { path: string }) => {
      apnsCalls.push(req.path);
      return { status: 200, body: "" };
    };

    const res = await sendPushForNotifications(
      fake.supabase as never,
      USER_ID,
      [{ kind: "budget_threshold", title: "Budget 80%", body: "Sisa dikit", url: "/budget", tag: "budget:1" }],
      { vapid: null, native: config, fetchImpl, apnsTransport },
    );
    expect(res).toEqual({ sent: 2, failed: 1, removed: 1 });
    expect(fcmCalls.sort()).toEqual(["fcm-token_gone_1234567890", "fcm-token_ok_1234567890"]);
    expect(apnsCalls).toEqual([`/3/device/${"AB".repeat(32)}`]);
    expect(fake.tables.native_push_tokens.map((t) => t.id)).toEqual(["t1", "t3", "t4"]);
  });

  it("treats a missing native_push_tokens table as no native tokens (Web Push keeps working)", async () => {
    const fcm = await generateRsaServiceAccount();
    const config = getNativePushConfigFromEnv({ [FCM_SERVICE_ACCOUNT_ENV]: fcm.rawJson });
    const base = createFakeSupabase({ push_subscriptions: [] });
    const supabase = {
      from: (name: string) => {
        if (name === "native_push_tokens") {
          return {
            select: () => ({
              eq: async () => ({ data: null, error: { code: "PGRST205", message: "missing table" } }),
            }),
          };
        }
        return (base.supabase as unknown as { from: (t: string) => unknown }).from(name);
      },
    };
    const res = await sendPushForNotifications(
      supabase as never,
      USER_ID,
      [{ kind: "budget_threshold", title: "T", body: "b", url: "/budget", tag: "t" }],
      { vapid: null, native: config, fetchImpl: vi.fn() as unknown as typeof fetch },
    );
    expect(res).toEqual({ sent: 0, failed: 0, removed: 0 });
  });

  it("sendTestPush reaches native devices too and cleans up gone tokens", async () => {
    const fcm = await generateRsaServiceAccount();
    vi.stubEnv(FCM_SERVICE_ACCOUNT_ENV, fcm.rawJson);
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    setup({
      push_subscriptions: [],
      native_push_tokens: [
        { id: "t1", user_id: USER_ID, platform: "android", token: "fcm-token_ok_1234567890" },
        { id: "t2", user_id: USER_ID, platform: "android", token: "fcm-token_gone_1234567890" },
      ],
    });
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url) === fcm.config.tokenUri) {
        return new Response(JSON.stringify({ access_token: "ya29.test", expires_in: 3600 }), { status: 200 });
      }
      const body = JSON.parse(String(init?.body));
      if (body.message.token.includes("gone")) {
        return new Response(JSON.stringify({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }), {
          status: 404,
        });
      }
      return new Response(JSON.stringify({ name: "ok" }), { status: 200 });
    }) as typeof fetch;
    vi.stubGlobal("fetch", fetchImpl);

    const res = await sendTestPush();
    expect(res?.ok).toBe(true);
    expect(res?.message).toMatch(/terkirim ke 1 perangkat/i);
    expect(res?.message).toMatch(/1 gagal/);
    expect(res?.message).toMatch(/1 langganan dibersihkan/);
  });
});
