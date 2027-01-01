"use server";

import { getCurrentUser } from "@/lib/auth/session";
import { toISODate, todayOf } from "@/lib/finance/period";
import {
  RECEIPT_MAX_DATA_URL_CHARS,
  buildReceiptPrompt,
  extractGeminiJson,
  isValidReceiptDataUrl,
  normalizeReceiptResult,
  type ReceiptScan,
} from "@/lib/imports/receipt";

export type ReceiptScanResponse =
  | { ok: true; data: ReceiptScan }
  | { ok: false; message: string };

const DEFAULT_MODEL = "gemini-3.5-flash-lite";

const RECEIPT_SCHEMA = {
  type: "OBJECT",
  properties: {
    merchant: { type: "STRING" },
    date: { type: "STRING" },
    total: { type: "NUMBER" },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          amount: { type: "NUMBER" },
        },
        required: ["name", "amount"],
      },
    },
    category: { type: "STRING" },
  },
  required: ["merchant", "date", "total", "items", "category"],
} as const;

/**
 * Baca foto struk memakai Gemini API (vision + JSON terstruktur), lalu
 * normalisasi menjadi `ReceiptScan`. API key hanya dipakai di server
 * (`GEMINI_API_KEY`), tidak pernah dikirim ke browser.
 */
export async function scanReceipt(input: {
  imageDataUrl?: unknown;
  categories?: unknown;
}): Promise<ReceiptScanResponse> {
  const { user } = await getCurrentUser();
  if (!user) return { ok: false, message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const imageDataUrl = input?.imageDataUrl;
  if (!isValidReceiptDataUrl(imageDataUrl)) {
    return {
      ok: false,
      message: `Foto struk tidak valid atau terlalu besar (maksimal ${Math.round(RECEIPT_MAX_DATA_URL_CHARS / 1000)} KB data). Coba foto ulang.`,
    };
  }

  const allowedCategories = Array.isArray(input?.categories)
    ? input.categories
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.replace(/\s+/g, " ").trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 80)
    : [];

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      message: "Scan struk belum dikonfigurasi. Isi GEMINI_API_KEY di environment server.",
    };
  }
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const todayISO = toISODate(todayOf());
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/.exec(imageDataUrl);
  if (!match) return { ok: false, message: "Format foto struk tidak didukung." };
  const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
  const base64 = match[2];

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { inline_data: { mime_type: mimeType, data: base64 } },
              { text: buildReceiptPrompt(todayISO, allowedCategories) },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: RECEIPT_SCHEMA,
        },
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return { ok: false, message: "Scan struk gagal. Periksa koneksi lalu coba lagi." };
  }

  if (!response.ok) {
    if (response.status === 429) {
      return {
        ok: false,
        message: "Layanan scan struk sedang sibuk atau kuota habis. Coba lagi sebentar lagi.",
      };
    }
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      return {
        ok: false,
        message:
          "Layanan scan struk menolak permintaan. Periksa GEMINI_API_KEY dan GEMINI_MODEL di server.",
      };
    }
    if (response.status === 404) {
      return {
        ok: false,
        message:
          "Model Gemini tidak tersedia untuk API key ini. Atur GEMINI_MODEL=gemini-3.5-flash-lite di server.",
      };
    }
    return { ok: false, message: "Scan struk gagal. Coba lagi sebentar lagi." };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, message: "Hasil scan tidak bisa dibaca. Coba lagi sebentar lagi." };
  }

  const raw = extractGeminiJson(payload);
  if (!raw) {
    return {
      ok: false,
      message: "Hasil scan tidak bisa dibaca. Coba foto struk yang lebih jelas.",
    };
  }

  const data = normalizeReceiptResult(raw, { allowedCategories });
  if (data.total <= 0) {
    return {
      ok: false,
      message: "Total struk tidak terbaca. Coba foto ulang dengan pencahayaan lebih baik.",
    };
  }

  return { ok: true, data };
}
