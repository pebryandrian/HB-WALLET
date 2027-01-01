import { describe, expect, it } from "vitest";

import { deleteAccountData } from "@/lib/profile/delete-account";
import { resetFinancialData } from "@/lib/profile/reset-data";
import { deleteUserReceiptObjects } from "@/lib/profile/storage-cleanup";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const BASE = "https://project.supabase.co";

type Call = { url: string; method: string; auth: string | null; body: string | null };

function storageFetch({
  files = [{ name: "tx1.jpg", id: "id-1" }, { name: "tx2.jpg", id: "id-2" }, { name: "sub", id: null }],
  listStatus = 200,
  removeStatus = 200,
}: {
  files?: Array<{ name: string; id: string | null }>;
  listStatus?: number;
  removeStatus?: number;
} = {}) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method,
      auth: headers.get("authorization"),
      body: typeof init?.body === "string" ? init.body : null,
    });
    if (url.includes("/storage/v1/object/list/")) {
      return new Response(listStatus === 200 ? JSON.stringify(files) : "error", { status: listStatus });
    }
    if (url.includes("/storage/v1/object/") && method === "DELETE") {
      return new Response(JSON.stringify([]), { status: removeStatus });
    }
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

describe("deleteUserReceiptObjects", () => {
  it("lists the user's folder and removes only file objects under it", async () => {
    const { fetchImpl, calls } = storageFetch();
    const ok = await deleteUserReceiptObjects({
      base: BASE,
      userId: USER_ID,
      adminKey: "service-key",
      fetchImpl,
    });
    expect(ok).toBe(true);

    const listCall = calls[0];
    expect(listCall.method).toBe("POST");
    expect(listCall.url).toBe(`${BASE}/storage/v1/object/list/receipts`);
    expect(listCall.auth).toBe("Bearer service-key");
    expect(JSON.parse(listCall.body!)).toMatchObject({ prefix: USER_ID, limit: 1000, offset: 0 });

    const removeCall = calls[1];
    expect(removeCall.method).toBe("DELETE");
    expect(removeCall.url).toBe(`${BASE}/storage/v1/object/receipts`);
    expect(removeCall.auth).toBe("Bearer service-key");
    expect(JSON.parse(removeCall.body!)).toEqual({
      prefixes: [`${USER_ID}/tx1.jpg`, `${USER_ID}/tx2.jpg`],
    });
  });

  it("skips removal when the folder is empty or the bucket does not exist yet", async () => {
    const empty = storageFetch({ files: [] });
    expect(
      await deleteUserReceiptObjects({
        base: BASE,
        userId: USER_ID,
        adminKey: "k",
        fetchImpl: empty.fetchImpl,
      }),
    ).toBe(true);
    expect(empty.calls).toHaveLength(1);

    for (const status of [400, 404]) {
      const missing = storageFetch({ listStatus: status });
      expect(
        await deleteUserReceiptObjects({
          base: BASE,
          userId: USER_ID,
          adminKey: "k",
          fetchImpl: missing.fetchImpl,
        }),
      ).toBe(true);
      expect(missing.calls).toHaveLength(1);
    }
  });

  it("reports failure when listing or removing fails", async () => {
    const listFails = storageFetch({ listStatus: 500 });
    expect(
      await deleteUserReceiptObjects({
        base: BASE,
        userId: USER_ID,
        adminKey: "k",
        fetchImpl: listFails.fetchImpl,
      }),
    ).toBe(false);

    const removeFails = storageFetch({ removeStatus: 500 });
    expect(
      await deleteUserReceiptObjects({
        base: BASE,
        userId: USER_ID,
        adminKey: "k",
        fetchImpl: removeFails.fetchImpl,
      }),
    ).toBe(false);
  });
});

describe("storage cleanup during reset and account deletion", () => {
  it("removes receipt photos before deleting financial rows on reset", async () => {
    const { fetchImpl, calls } = storageFetch();
    const res = await resetFinancialData({
      userId: USER_ID,
      url: BASE,
      adminKey: "service-key",
      fetchImpl,
    });
    expect(res).toEqual({ ok: true });

    const urls = calls.map((c) => c.url.replace(BASE, ""));
    const removeIdx = urls.indexOf("/storage/v1/object/receipts");
    expect(removeIdx).toBeGreaterThanOrEqual(0);
    expect(removeIdx).toBeLessThan(urls.indexOf(`/rest/v1/transactions?user_id=eq.${USER_ID}`));
    expect(urls.at(-1)).toBe("/rest/v1/rpc/seed_default_categories");
    expect(JSON.parse(calls[1].body!)).toEqual({
      prefixes: [`${USER_ID}/tx1.jpg`, `${USER_ID}/tx2.jpg`],
    });
  });

  it("removes receipt photos before closing the auth account", async () => {
    const { fetchImpl, calls } = storageFetch();
    const res = await deleteAccountData({
      userId: USER_ID,
      url: BASE,
      adminKey: "service-key",
      fetchImpl,
    });
    expect(res).toEqual({ ok: true });

    const urls = calls.map((c) => c.url.replace(BASE, ""));
    const removeIdx = urls.indexOf("/storage/v1/object/receipts");
    const authIdx = urls.indexOf(`/auth/v1/admin/users/${USER_ID}`);
    expect(removeIdx).toBeGreaterThanOrEqual(0);
    expect(removeIdx).toBeLessThan(authIdx);
    expect(authIdx).toBe(urls.length - 1);
  });

  it("aborts reset when photo cleanup fails instead of leaving orphan photos", async () => {
    const { fetchImpl, calls } = storageFetch({ listStatus: 500 });
    const res = await resetFinancialData({
      userId: USER_ID,
      url: BASE,
      adminKey: "service-key",
      fetchImpl,
    });
    expect(res.ok).toBe(false);
    expect(calls.some((c) => c.url.includes("/rest/v1/transactions"))).toBe(false);
  });
});
