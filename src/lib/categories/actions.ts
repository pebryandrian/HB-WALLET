"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { isMissingBucketColumn, mapDbError } from "@/lib/errors";
import { categorySchema, fieldErrors, uuidSchema } from "@/lib/validation";
import type { CategoryType } from "@/types/db";

export type CategoryState =
  | { fields?: Record<string, string>; message?: string; ok?: boolean }
  | undefined;

const NOT_FOUND = "Kategori tidak ditemukan.";
const BUCKET_MIGRATION_MESSAGE =
  "Perubahan lain tersimpan, tetapi kelompok 50/30/20 butuh migrasi 0014 di Supabase.";

function revalidateCategoryPages() {
  revalidatePath("/dashboard");
  revalidatePath("/kategori");
  revalidatePath("/transaksi");
  revalidatePath("/budget");
  revalidatePath("/onboarding");
}

function parseForm(formData: FormData) {
  const rawBucket = formData.get("bucket");
  const bucket = typeof rawBucket === "string" && rawBucket.length > 0 ? rawBucket : null;
  return categorySchema.safeParse({
    name: formData.get("name"),
    icon: formData.get("icon") || "tag",
    type: formData.get("type"),
    bucket,
  });
}

export async function createCategory(
  _prev: CategoryState,
  formData: FormData,
): Promise<CategoryState> {
  const parsed = parseForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const base = {
    user_id: user.id,
    name: parsed.data.name,
    icon: parsed.data.icon,
    type: parsed.data.type as CategoryType,
    sort_order: 99,
  };
  const bucket = parsed.data.type === "expense" ? (parsed.data.bucket ?? null) : null;

  const { data: inserted, error } = await supabase
    .from("categories")
    .insert({ ...base, bucket })
    .select("id")
    .single();

  if (error) {
    if (!isMissingBucketColumn(error)) {
      return { message: mapDbError(error, "Gagal menyimpan kategori. Coba lagi sebentar lagi.") };
    }
    // Kolom belum ada (migrasi 0014 belum diterapkan): simpan kategori apa adanya
    // supaya halaman Kategori tetap bisa menambah kategori.
    const { data: legacyInserted, error: legacyError } = await supabase
      .from("categories")
      .insert(base)
      .select("id")
      .single();
    if (legacyError) {
      return { message: mapDbError(legacyError, "Gagal menyimpan kategori. Coba lagi sebentar lagi.") };
    }
    if (!legacyInserted) return { message: "Gagal menyimpan kategori. Coba lagi sebentar lagi." };

    revalidateCategoryPages();
    return {
      ok: true,
      message: `Kategori "${parsed.data.name}" dibuat. Kelompok 50/30/20 aktif setelah migrasi 0014 diterapkan.`,
    };
  }
  if (!inserted) return { message: "Gagal menyimpan kategori. Coba lagi sebentar lagi." };

  revalidateCategoryPages();
  return { ok: true, message: `Kategori "${parsed.data.name}" dibuat.` };
}

export async function updateCategory(
  _prev: CategoryState,
  formData: FormData,
): Promise<CategoryState> {
  const idParsed = uuidSchema.safeParse(formData.get("id"));
  if (!idParsed.success) return { message: NOT_FOUND };

  const parsed = parseForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const bucket = parsed.data.type === "expense" ? (parsed.data.bucket ?? null) : null;
  const { data: updated, error } = await supabase
    .from("categories")
    .update({
      name: parsed.data.name,
      icon: parsed.data.icon,
      type: parsed.data.type as CategoryType,
      bucket,
    })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (!isMissingBucketColumn(error)) {
      return { message: mapDbError(error, "Gagal menyimpan perubahan.") };
    }
    const { data: legacyUpdated, error: legacyError } = await supabase
      .from("categories")
      .update({
        name: parsed.data.name,
        icon: parsed.data.icon,
        type: parsed.data.type as CategoryType,
      })
      .eq("id", idParsed.data)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();
    if (legacyError) return { message: mapDbError(legacyError, "Gagal menyimpan perubahan.") };
    if (!legacyUpdated) return { message: NOT_FOUND };

    revalidateCategoryPages();
    return { ok: true, message: BUCKET_MIGRATION_MESSAGE };
  }
  if (!updated) return { message: NOT_FOUND };

  revalidateCategoryPages();
  return { ok: true, message: "Perubahan disimpan." };
}

export async function setCategoryArchived(id: string, archived: boolean): Promise<CategoryState> {
  const idParsed = uuidSchema.safeParse(id);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: updated, error } = await supabase
    .from("categories")
    .update({ archived })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal mengubah status kategori.") };
  if (!updated) return { message: NOT_FOUND };

  revalidateCategoryPages();
  return { ok: true, message: archived ? "Kategori diarsipkan." : "Kategori diaktifkan lagi." };
}

/** Hapus permanen. Ditolak bila kategori sudah dipakai transaksi atau budget. */
export async function deleteCategory(id: string): Promise<CategoryState> {
  const idParsed = uuidSchema.safeParse(id);
  if (!idParsed.success) return { message: NOT_FOUND };
  const categoryId = idParsed.data;

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const [
    { count: txCount, error: txError },
    { count: budgetCount, error: budgetError },
  ] = await Promise.all([
    supabase
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("category_id", categoryId),
    supabase
      .from("budgets")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("category_id", categoryId),
  ]);

  if (txError || budgetError) {
    return { message: "Gagal memeriksa pemakaian kategori. Coba lagi sebentar lagi." };
  }

  if ((txCount ?? 0) > 0) {
    return {
      message: `Kategori ini dipakai di ${txCount} transaksi. Arsipkan saja supaya riwayatnya tetap utuh.`,
    };
  }
  if ((budgetCount ?? 0) > 0) {
    return { message: "Kategori ini masih punya budget. Hapus budget-nya dulu, atau arsipkan saja." };
  }

  const { data: deleted, error } = await supabase
    .from("categories")
    .delete()
    .eq("id", categoryId)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal menghapus kategori.") };
  if (!deleted) return { message: NOT_FOUND };

  revalidateCategoryPages();
  return { ok: true, message: "Kategori dihapus." };
}
