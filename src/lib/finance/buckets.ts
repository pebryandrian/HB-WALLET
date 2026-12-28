/**
 * Aturan alokasi 50/30/20: kelompokkan pengeluaran ke tiga keranjang
 * (kebutuhan, keinginan, tabungan) lalu bandingkan dengan porsi ideal dari
 * pemasukan periode berjalan. Porsi bisa diubah di Pengaturan/Budget dan
 * disimpan di `profiles.meta.bucketRule` (default 50/30/20).
 */

export const BUCKET_KEYS = ["need", "want", "saving"] as const;
export type BucketKey = (typeof BUCKET_KEYS)[number];

export interface BucketRatios {
  need: number;
  want: number;
  saving: number;
}

export const DEFAULT_BUCKET_RATIOS: BucketRatios = {
  need: 50,
  want: 30,
  saving: 20,
};

export const BUCKET_RULE_META_KEY = "bucketRule";

export const BUCKET_META: Record<
  BucketKey,
  { label: string; shortLabel: string; description: string; color: string }
> = {
  need: {
    label: "Kebutuhan",
    shortLabel: "Kebutuhan",
    description: "Hal wajib: makan, transport, tagihan, kesehatan.",
    color: "bg-block-blue",
  },
  want: {
    label: "Keinginan",
    shortLabel: "Keinginan",
    description: "Gaya hidup: hiburan, jajan, belanja.",
    color: "bg-block-pink",
  },
  saving: {
    label: "Tabungan",
    shortLabel: "Tabungan",
    description: "Menabung, investasi, dana darurat.",
    color: "bg-block-green",
  },
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function normalizeBucket(value: unknown): BucketKey | null {
  return typeof value === "string" && (BUCKET_KEYS as readonly string[]).includes(value)
    ? (value as BucketKey)
    : null;
}

function asPercent(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  if (rounded < 0 || rounded > 100) return null;
  return rounded;
}

/** Porsi 50/30/20 akun dari `profiles.meta`, fallback default bila tidak valid. */
export function resolveBucketRatios(meta: unknown): BucketRatios {
  const stored = asRecord(asRecord(meta)?.[BUCKET_RULE_META_KEY]);
  const need = asPercent(stored?.need);
  const want = asPercent(stored?.want);
  const saving = asPercent(stored?.saving);
  if (need === null || want === null || saving === null) return { ...DEFAULT_BUCKET_RATIOS };
  if (need + want + saving !== 100) return { ...DEFAULT_BUCKET_RATIOS };
  return { need, want, saving };
}

/** Gabungkan porsi bucket ke `profiles.meta` tanpa menghapus kunci lain. */
export function mergeBucketRuleMeta(meta: unknown, ratios: BucketRatios): Record<string, unknown> {
  return {
    ...(asRecord(meta) ?? {}),
    [BUCKET_RULE_META_KEY]: { need: ratios.need, want: ratios.want, saving: ratios.saving },
  };
}

export interface BucketSummary {
  key: BucketKey;
  label: string;
  description: string;
  color: string;
  percent: number;
  target: number;
  spent: number;
  remaining: number;
  ratio: number;
  status: "aman" | "waspada" | "lewat";
}

export interface BucketOverview {
  income: number;
  ratios: BucketRatios;
  items: BucketSummary[];
  /** Pengeluaran yang kategorinya belum punya bucket (atau tanpa kategori). */
  unassigned: number;
}

function bucketStatus(ratio: number): BucketSummary["status"] {
  if (ratio >= 1) return "lewat";
  if (ratio >= 0.8) return "waspada";
  return "aman";
}

/**
 * Ringkasan 50/30/20 untuk satu periode:
 * - target tiap bucket = porsi × total pemasukan periode,
 * - terpakai = pengeluaran (expense) yang kategorinya dipetakan ke bucket itu,
 * - pengeluaran tanpa bucket dikumpulkan di `unassigned` agar selisih tetap jelas.
 */
export function computeBucketOverview(input: {
  income: number;
  ratios: BucketRatios;
  categoryBucket: Map<string, BucketKey | null>;
  transactions: { type: string; category_id: string | null; amount: number }[];
}): BucketOverview {
  const income = Math.max(0, Math.round(input.income));
  const spentBy: Record<BucketKey, number> = { need: 0, want: 0, saving: 0 };
  let unassigned = 0;

  for (const t of input.transactions) {
    if (t.type !== "expense") continue;
    const bucket = t.category_id ? (input.categoryBucket.get(t.category_id) ?? null) : null;
    if (bucket) spentBy[bucket] += t.amount;
    else unassigned += t.amount;
  }

  const items: BucketSummary[] = BUCKET_KEYS.map((key) => {
    const percent = input.ratios[key];
    const target = Math.round((income * percent) / 100);
    const spent = spentBy[key];
    const rawRatio = target > 0 ? spent / target : spent > 0 ? Infinity : 0;
    const ratio = Number.isFinite(rawRatio) ? rawRatio : 999;
    return {
      key,
      label: BUCKET_META[key].label,
      description: BUCKET_META[key].description,
      color: BUCKET_META[key].color,
      percent,
      target,
      spent,
      remaining: target - spent,
      ratio,
      status: bucketStatus(rawRatio),
    };
  });

  return { income, ratios: { ...input.ratios }, items, unassigned };
}
