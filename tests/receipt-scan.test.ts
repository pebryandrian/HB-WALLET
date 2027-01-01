import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const state = vi.hoisted(() => ({ current: null as null | { userId: string | null } }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => ({
    supabase: {},
    user: state.current?.userId ? { id: state.current.userId } : null,
  }),
}));

import {
  RECEIPT_MAX_DATA_URL_CHARS,
  buildReceiptPrompt,
  extractGeminiJson,
  formatReceiptNote,
  isValidReceiptDataUrl,
  normalizeReceiptResult,
} from "@/lib/imports/receipt";
import { scanReceipt } from "@/lib/imports/receipt-actions";

const IMAGE = `data:image/jpeg;base64,${"A".repeat(64)}`;

function geminiResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function geminiJsonText(data: unknown): Response {
  return geminiResponse({
    candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] } }],
  });
}

function installFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit; body: string }> = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const requestInit = init ?? {};
    calls.push({ url, init: requestInit, body: String(requestInit.body ?? "") });
    return handler(url, requestInit);
  }) as typeof fetch;
  vi.stubGlobal("fetch", fetchImpl);
  return calls;
}

beforeEach(() => {
  state.current = { userId: USER_ID };
  vi.unstubAllEnvs();
  vi.stubEnv("GEMINI_API_KEY", "test-gemini-key");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("receipt helpers", () => {
  it("validates image data URLs and enforces the size cap", () => {
    expect(isValidReceiptDataUrl(IMAGE)).toBe(true);
    expect(isValidReceiptDataUrl("data:image/png;base64,AAAA")).toBe(false);
    expect(isValidReceiptDataUrl("data:text/plain;base64,AAAA")).toBe(false);
    expect(
      isValidReceiptDataUrl(`data:image/jpeg;base64,${"A".repeat(RECEIPT_MAX_DATA_URL_CHARS)}`),
    ).toBe(false);
    expect(isValidReceiptDataUrl(null)).toBe(false);
  });

  it("formats item breakdown notes and truncates them to 200 characters", () => {
    expect(formatReceiptNote([])).toBe("");
    const simple = formatReceiptNote([
      { name: "Kopi", amount: 18_000 },
      { name: "Roti", amount: 12_000 },
    ]);
    expect(simple.startsWith("Item: Kopi ")).toBe(true);
    expect(simple).toContain("Roti ");
    expect(simple.length).toBeLessThanOrEqual(200);

    const many = Array.from({ length: 30 }, (_, index) => ({
      name: `Barang ${index + 1}`,
      amount: 12_345,
    }));
    const long = formatReceiptNote(many);
    expect(long.length).toBeLessThanOrEqual(200);
    expect(long).toMatch(/\(\+\d+ item lain\)/);
  });

  it("normalizes model output: totals, dates, items, category, and merchant fallback", () => {
    const normalized = normalizeReceiptResult(
      {
        merchant: "  Indomaret   Sudirman ",
        date: "2027-01-05",
        total: "Rp 45.000",
        items: [
          { name: "Kopi", amount: "18.000" },
          { name: "", amount: 5_000 },
          { name: "Roti", amount: 27_000 },
          { name: "Nol", amount: 0 },
        ],
        category: "makan & minum",
      },
      { allowedCategories: ["Makan & Minum", "Transport"] },
    );
    expect(normalized).toMatchObject({
      merchant: "Indomaret Sudirman",
      date: "2027-01-05",
      total: 45_000,
      category: "Makan & Minum",
    });
    expect(normalized.items).toEqual([
      { name: "Kopi", amount: 18_000 },
      { name: "Roti", amount: 27_000 },
    ]);
    expect(normalized.note).toContain("Kopi ");

    const fallback = normalizeReceiptResult({
      merchant: "",
      date: "2027-02-31",
      total: 0,
      items: [{ name: "Teh", amount: 8_000 }],
      category: "tidak ada",
    });
    expect(fallback).toMatchObject({
      merchant: "Belanja",
      date: "",
      total: 8_000,
      category: "",
    });

    const fuzzy = normalizeReceiptResult(
      { merchant: "Warung", total: 10_000, category: "makanan & minuman" },
      { allowedCategories: ["Makan & Minum", "Transport"] },
    );
    expect(fuzzy.category).toBe("Makan & Minum");
  });

  it("extracts JSON from Gemini text parts, including code fences and surrounding prose", () => {
    expect(
      extractGeminiJson({
        candidates: [{ content: { parts: [{ text: '```json\n{"merchant":"Toko","total":1000}\n```' }] } }],
      }),
    ).toEqual({ merchant: "Toko", total: 1000 });
    expect(
      extractGeminiJson({
        candidates: [{ content: { parts: [{ text: 'Berikut hasilnya: {"merchant":"X","total":2} selesai.' }] } }],
      }),
    ).toEqual({ merchant: "X", total: 2 });
    expect(extractGeminiJson({ candidates: [{ content: { parts: [{ text: "bukan json" }] } }] })).toBeNull();
    expect(extractGeminiJson({})).toBeNull();
  });

  it("builds a prompt that includes the date and allowed categories", () => {
    const prompt = buildReceiptPrompt("2027-01-01", ["Makan & Minum", "Transport"]);
    expect(prompt).toContain("2027-01-01");
    expect(prompt).toContain("Makan & Minum, Transport");
    expect(prompt).toContain("YYYY-MM-DD");
  });
});

describe("scanReceipt action", () => {
  it("requires a session before calling Gemini", async () => {
    state.current = { userId: null };
    const calls = installFetch(() => geminiJsonText({}));
    const res = await scanReceipt({ imageDataUrl: IMAGE, categories: [] });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/sesi habis/i);
    expect(calls).toHaveLength(0);
  });

  it("rejects invalid image payloads and missing API key without calling Gemini", async () => {
    const calls = installFetch(() => geminiJsonText({}));
    const invalid = await scanReceipt({ imageDataUrl: "bukan-gambar", categories: [] });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.message).toMatch(/tidak valid/i);

    vi.stubEnv("GEMINI_API_KEY", "");
    const missing = await scanReceipt({ imageDataUrl: IMAGE, categories: [] });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.message).toMatch(/belum dikonfigurasi/i);
    expect(calls).toHaveLength(0);
  });

  it("calls Gemini with the image, prompt, and schema, then returns normalized data", async () => {
    const calls = installFetch(() =>
      geminiJsonText({
        merchant: "Indomaret",
        date: "2027-01-05",
        total: 45_000,
        items: [
          { name: "Kopi", amount: 18_000 },
          { name: "Roti", amount: 27_000 },
        ],
        category: "Makan & Minum",
      }),
    );
    const res = await scanReceipt({
      imageDataUrl: IMAGE,
      categories: ["Makan & Minum", "Transport"],
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toMatchObject({
        merchant: "Indomaret",
        date: "2027-01-05",
        total: 45_000,
        category: "Makan & Minum",
      });
      expect(res.data.items).toHaveLength(2);
      expect(res.data.note).toContain("Kopi");
    }

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain("/v1beta/models/gemini-3.5-flash-lite:generateContent");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("test-gemini-key");
    const body = JSON.parse(calls[0].body);
    expect(body.contents[0].parts[0].inline_data).toEqual({
      mime_type: "image/jpeg",
      data: "A".repeat(64),
    });
    expect(body.contents[0].parts[1].text).toContain("Makan & Minum, Transport");
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseSchema.required).toContain("total");
  });

  it("uses GEMINI_MODEL when configured", async () => {
    vi.stubEnv("GEMINI_MODEL", "gemini-2.5-flash-lite");
    const calls = installFetch(() =>
      geminiJsonText({ merchant: "Toko", date: "", total: 10_000, items: [], category: "" }),
    );
    const res = await scanReceipt({ imageDataUrl: IMAGE, categories: [] });
    expect(res.ok).toBe(true);
    expect(calls[0].url).toContain("/models/gemini-2.5-flash-lite:generateContent");
  });

  it("returns friendly errors for quota, auth, unreadable responses, unreadable totals, and network failures", async () => {
    installFetch(() => geminiResponse({}, 429));
    const quota = await scanReceipt({ imageDataUrl: IMAGE, categories: [] });
    expect(quota.ok).toBe(false);
    if (!quota.ok) expect(quota.message).toMatch(/sibuk|kuota/i);

    installFetch(() => geminiResponse({}, 403));
    const auth = await scanReceipt({ imageDataUrl: IMAGE, categories: [] });
    expect(auth.ok).toBe(false);
    if (!auth.ok) expect(auth.message).toMatch(/GEMINI_API_KEY/);

    installFetch(() => geminiResponse({ error: { status: "NOT_FOUND" } }, 404));
    const missingModel = await scanReceipt({ imageDataUrl: IMAGE, categories: [] });
    expect(missingModel.ok).toBe(false);
    if (!missingModel.ok) expect(missingModel.message).toMatch(/gemini-3\.5-flash-lite/);

    installFetch(() => geminiResponse({ candidates: [] }));
    const unreadable = await scanReceipt({ imageDataUrl: IMAGE, categories: [] });
    expect(unreadable.ok).toBe(false);
    if (!unreadable.ok) expect(unreadable.message).toMatch(/tidak bisa dibaca/i);

    installFetch(() =>
      geminiJsonText({ merchant: "Toko", date: "", total: 0, items: [], category: "" }),
    );
    const zero = await scanReceipt({ imageDataUrl: IMAGE, categories: [] });
    expect(zero.ok).toBe(false);
    if (!zero.ok) expect(zero.message).toMatch(/total struk tidak terbaca/i);

    installFetch(() => {
      throw new Error("network");
    });
    const network = await scanReceipt({ imageDataUrl: IMAGE, categories: [] });
    expect(network.ok).toBe(false);
    if (!network.ok) expect(network.message).toMatch(/periksa koneksi/i);
  });
});
