import { BUCKET_KEYS, type BucketKey, type BucketRatios } from "./buckets";
import { budgetStatus, type BudgetStatus } from "./budget";

/**
 * Template budget 50/30/20: dari pemasukan satu periode, buat batas budget per
 * kategori pengeluaran aktif sesuai kelompoknya. Porsi tiap kelompok dibagi
 * rata ke kategori aktif di kelompok itu (dibulatkan ke bawah ke ribuan penuh)
 * supaya total kategori tidak melebihi target kelompok.
 */

export interface TemplateCategory {
  id: string;
  name: string;
  bucket: BucketKey | null;
  archived?: boolean;
  type?: string;
}

export interface TemplateEntry {
  categoryId: string;
  name: string;
  bucket: BucketKey;
  amount: number;
}

export interface TemplatePlan {
  entries: TemplateEntry[];
  /** Kategori aktif tanpa kelompok (atau kategori tanpa kelompok yang dilewati). */
  withoutBucket: TemplateCategory[];
  /** Kategori yang sudah punya budget bulan ini — tidak ditimpa. */
  skippedExisting: TemplateCategory[];
  /** Bagian kelompok yang terlalu kecil (< Rp1.000) sehingga dilewati. */
  skippedSmall: TemplateCategory[];
}

/** Pembulatan ke bawah ke kelipatan 1.000 supaya jumlah tidak melebihi target. */
function floorThousand(value: number): number {
  return Math.floor(value / 1_000) * 1_000;
}

/**
 * Budget total dari template: pemasukan − porsi tabungan (uang yang aman
 * dibelanjakan), dibulatkan ke bawah ke ribuan. 0 berarti tidak ada budget
 * total yang perlu dibuat (pemasukan nol, porsi tabungan 100%, atau < Rp1.000).
 */
export function buildBucketTotalBudget(income: number, ratios: BucketRatios): number {
  const safeIncome = Math.max(0, Math.round(income));
  if (safeIncome <= 0 || ratios.saving >= 100) return 0;
  const amount = floorThousand((safeIncome * (100 - ratios.saving)) / 100);
  return amount >= 1_000 ? amount : 0;
}

export function buildBucketBudgetTemplate(input: {
  income: number;
  ratios: BucketRatios;
  categories: TemplateCategory[];
  /** Id kategori yang sudah punya budget di bulan target. */
  existingCategoryIds: string[];
}): TemplatePlan {
  const income = Math.max(0, Math.round(input.income));
  const existing = new Set(input.existingCategoryIds);
  const expense = input.categories.filter(
    (c) => !c.archived && (c.type === undefined || c.type === "expense"),
  );

  const withoutBucket = expense.filter((c) => c.bucket === null);
  const skippedExisting = expense.filter((c) => c.bucket !== null && existing.has(c.id));

  const entries: TemplateEntry[] = [];
  const skippedSmall: TemplateCategory[] = [];

  for (const bucket of BUCKET_KEYS) {
    const percent = input.ratios[bucket];
    if (percent <= 0) continue;
    // Kategori yang sudah punya budget tidak dihitung ke pembagian supaya
    // anggaran yang tersisa fokus ke kategori baru.
    const targets = expense.filter((c) => c.bucket === bucket && !existing.has(c.id));
    if (targets.length === 0) continue;
    const bucketAmount = (income * percent) / 100;
    const perCategory = floorThousand(bucketAmount / targets.length);
    if (perCategory < 1_000) {
      skippedSmall.push(...targets);
      continue;
    }
    for (const category of targets) {
      entries.push({
        categoryId: category.id,
        name: category.name,
        bucket,
        amount: perCategory,
      });
    }
  }

  return { entries, withoutBucket, skippedExisting, skippedSmall };
}

/** Ringkasan status keseluruhan budget kategori untuk pill ringkas di kartu. */
export function worstStatus(statuses: BudgetStatus[]): BudgetStatus {
  let worst: BudgetStatus = "aman";
  for (const s of statuses) {
    if (s === "lewat") return "lewat";
    if (s === "waspada") worst = "waspada";
  }
  return worst;
}

export { budgetStatus };
