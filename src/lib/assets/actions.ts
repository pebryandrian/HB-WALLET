"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { isMissingMigrationObject, mapDbError } from "@/lib/errors";
import { assetSchema, fieldErrors, uuidSchema } from "@/lib/validation";
import type { AssetKind } from "@/types/db";

export type AssetState =
  | { fields?: Record<string, string>; message?: string; ok?: boolean }
  | undefined;

const NOT_FOUND = "Aset tidak ditemukan.";
const MIGRATION_MESSAGE =
  "Fitur aset belum aktif. Terapkan migrasi 0015 di Supabase terlebih dahulu.";

function revalidateAssetPages() {
  revalidatePath("/aset");
  revalidatePath("/dashboard");
}

function parseMoney(value: FormDataEntryValue | null): number {
  const raw = typeof value === "string" ? value.replace(/[^\d-]/g, "") : "";
  return Number(raw || 0);
}

function parseAssetForm(formData: FormData) {
  return assetSchema.safeParse({
    name: formData.get("name") ?? "",
    kind: formData.get("kind") ?? "",
    value: parseMoney(formData.get("value")),
    note: formData.get("note") || undefined,
  });
}

export async function createAsset(_prev: AssetState, formData: FormData): Promise<AssetState> {
  const parsed = parseAssetForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { error } = await supabase.from("assets").insert({
    user_id: user.id,
    name: parsed.data.name,
    kind: parsed.data.kind as AssetKind,
    value: parsed.data.value,
    note: parsed.data.note ?? null,
    archived: false,
  });

  if (error) {
    if (isMissingMigrationObject(error)) return { message: MIGRATION_MESSAGE };
    return { message: mapDbError(error, "Gagal menyimpan aset. Coba lagi sebentar lagi.") };
  }

  revalidateAssetPages();
  return { ok: true, message: `Aset "${parsed.data.name}" ditambahkan.` };
}

export async function updateAsset(_prev: AssetState, formData: FormData): Promise<AssetState> {
  const idParsed = uuidSchema.safeParse(formData.get("id"));
  if (!idParsed.success) return { message: NOT_FOUND };

  const parsed = parseAssetForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { data: updated, error } = await supabase
    .from("assets")
    .update({
      name: parsed.data.name,
      kind: parsed.data.kind as AssetKind,
      value: parsed.data.value,
      note: parsed.data.note ?? null,
    })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (isMissingMigrationObject(error)) return { message: MIGRATION_MESSAGE };
    return { message: mapDbError(error, "Gagal menyimpan perubahan.") };
  }
  if (!updated) return { message: NOT_FOUND };

  revalidateAssetPages();
  return { ok: true, message: "Perubahan aset disimpan." };
}

export async function setAssetArchived(rawId: string, archived: boolean): Promise<AssetState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: updated, error } = await supabase
    .from("assets")
    .update({ archived })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (isMissingMigrationObject(error)) return { message: MIGRATION_MESSAGE };
    return { message: mapDbError(error, "Gagal mengubah status aset.") };
  }
  if (!updated) return { message: NOT_FOUND };

  revalidateAssetPages();
  return { ok: true, message: archived ? "Aset diarsipkan." : "Aset diaktifkan lagi." };
}

export async function deleteAsset(rawId: string): Promise<AssetState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: deleted, error } = await supabase
    .from("assets")
    .delete()
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (isMissingMigrationObject(error)) return { message: MIGRATION_MESSAGE };
    return { message: mapDbError(error, "Gagal menghapus aset.") };
  }
  if (!deleted) return { message: NOT_FOUND };

  revalidateAssetPages();
  return { ok: true, message: "Aset dihapus." };
}
