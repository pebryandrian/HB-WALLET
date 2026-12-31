import { assertNoDbError, isMissingBucketColumn } from "@/lib/errors";
import type { TemplateCategory } from "@/lib/finance/budget-template";
import { normalizeBucket } from "@/lib/finance/buckets";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

/**
 * Kategori pengeluaran aktif untuk pratinjau template 50/30/20 di onboarding.
 * Sebelum migrasi 0014 (kolom `categories.bucket` belum ada) kembalikan daftar
 * dengan bucket null + `bucketsAvailable: false` supaya onboarding tetap jalan
 * dengan isian budget total manual.
 */
export async function getOnboardingTemplateCategories(
  supabase: SB,
  userId: string,
): Promise<{ categories: TemplateCategory[]; bucketsAvailable: boolean }> {
  const first = await supabase
    .from("categories")
    .select("id, name, type, archived, bucket")
    .eq("user_id", userId)
    .order("sort_order");

  let rows: (Omit<TemplateCategory, "bucket"> & { bucket?: unknown })[] = [];
  let bucketsAvailable = true;
  if (first.error && isMissingBucketColumn(first.error)) {
    bucketsAvailable = false;
    const retry = await supabase
      .from("categories")
      .select("id, name, type, archived")
      .eq("user_id", userId)
      .order("sort_order");
    assertNoDbError(retry.error, "onboarding categories");
    rows = (retry.data ?? []) as (Omit<TemplateCategory, "bucket"> & { bucket?: unknown })[];
  } else {
    assertNoDbError(first.error, "onboarding categories");
    rows = (first.data ?? []) as (Omit<TemplateCategory, "bucket"> & { bucket?: unknown })[];
  }

  const categories: TemplateCategory[] = rows
    .filter((c) => (c.type === undefined || c.type === "expense") && !c.archived)
    .map((c) => ({
      id: c.id,
      name: c.name,
      bucket: bucketsAvailable ? normalizeBucket(c.bucket) : null,
      archived: false,
      type: "expense",
    }));

  return { categories, bucketsAvailable };
}
