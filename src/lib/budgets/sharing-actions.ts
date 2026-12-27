"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { isMissingMigrationObject, mapDbError } from "@/lib/errors";
import {
  formatInviteCode,
  inviteStatusMessage,
  INVITE_ACTIVE_LIMIT,
  rpcRows,
  sharedBudgetSaveMessage,
} from "@/lib/finance/sharing";
import {
  budgetInviteCodeSchema,
  budgetRoleSchema,
  budgetSchema,
  fieldErrors,
  uuidSchema,
} from "@/lib/validation";
import type { BudgetRole } from "@/types/db";

export type ShareState =
  | {
      fields?: Record<string, string>;
      message?: string;
      ok?: boolean;
      /** Kode undangan baru (hanya dari createInviteCode). */
      code?: string;
      expiresAt?: string;
    }
  | undefined;

const SESSION_EXPIRED = "Sesi habis. Muat ulang halaman lalu coba lagi.";
const NEEDS_MIGRATION =
  "Fitur berbagi budget belum aktif. Terapkan migrasi 0010 di Supabase terlebih dahulu.";
const NEEDS_EDITOR_MIGRATION =
  "Fitur role editor belum aktif. Terapkan migrasi 0012 di Supabase terlebih dahulu.";

function revalidateSharingPages() {
  revalidatePath("/pengaturan");
  revalidatePath("/budget");
}

/**
 * Buat kode undangan sekali pakai untuk budget milik pengguna (berlaku 7 hari).
 * `role` default viewer (hanya lihat); editor boleh mengubah batas budget.
 */
export async function createInviteCode(role: BudgetRole = "viewer"): Promise<ShareState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: SESSION_EXPIRED };

  const roleParsed = budgetRoleSchema.safeParse(role);
  if (!roleParsed.success) return { ok: false, message: "Role undangan tidak valid." };

  const { data, error } = await supabase.rpc("create_budget_invite", { p_role: roleParsed.data });
  if (error) {
    if (isMissingMigrationObject(error)) return { ok: false, message: NEEDS_MIGRATION };
    return { ok: false, message: mapDbError(error, "Gagal membuat kode undangan. Coba lagi sebentar lagi.") };
  }

  const row = rpcRows<{ status?: string; code?: string | null; expires_at?: string | null }>(data)[0];
  if (!row || row.status === "unauthenticated") return { message: SESSION_EXPIRED };
  if (row.status === "limit") {
    return {
      ok: false,
      message: `Maksimal ${INVITE_ACTIVE_LIMIT} kode undangan aktif. Cabut salah satu kode dulu atau tunggu sampai kedaluwarsa.`,
    };
  }
  if (row.status === "invalid_role") return { ok: false, message: "Role undangan tidak valid." };
  if (row.status !== "ok" || !row.code) {
    return { ok: false, message: "Gagal membuat kode undangan. Coba lagi sebentar lagi." };
  }

  revalidateSharingPages();
  const roleText = roleParsed.data === "editor" ? " (bisa mengubah)" : " (hanya lihat)";
  return {
    ok: true,
    code: row.code,
    expiresAt: row.expires_at ?? undefined,
    message: `Kode ${formatInviteCode(row.code)} dibuat${roleText}. Bagikan ke orang yang kamu percaya.`,
  };
}

/** Cabut kode undangan yang belum dipakai. */
export async function revokeInviteCode(rawCode: string): Promise<ShareState> {
  const parsed = budgetInviteCodeSchema.safeParse({ code: rawCode ?? "" });
  if (!parsed.success) return { message: "Kode undangan tidak valid." };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: SESSION_EXPIRED };

  const { data, error } = await supabase.rpc("revoke_budget_invite", { p_code: parsed.data.code });
  if (error) {
    if (isMissingMigrationObject(error)) return { ok: false, message: NEEDS_MIGRATION };
    return { ok: false, message: mapDbError(error, "Gagal mencabut kode undangan. Coba lagi sebentar lagi.") };
  }
  if (data !== true) return { ok: false, message: "Kode undangan sudah tidak aktif." };

  revalidateSharingPages();
  return { ok: true, message: "Kode undangan dicabut." };
}

/** Tukarkan kode undangan menjadi keanggotaan (role viewer / hanya lihat). */
export async function redeemInviteCode(_prev: ShareState, formData: FormData): Promise<ShareState> {
  const parsed = budgetInviteCodeSchema.safeParse({ code: formData.get("code") ?? "" });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: SESSION_EXPIRED };

  const { data, error } = await supabase.rpc("redeem_budget_invite", { p_code: parsed.data.code });
  if (error) {
    if (isMissingMigrationObject(error)) return { ok: false, message: NEEDS_MIGRATION };
    return { ok: false, message: mapDbError(error, "Gagal memakai kode undangan. Coba lagi sebentar lagi.") };
  }

  const row = rpcRows<{ status?: string }>(data)[0];
  const result = inviteStatusMessage(row?.status ?? "invalid");
  if (result.ok) revalidateSharingPages();
  return result;
}

/** Keluar dari budget bersama milik pemilik lain. */
export async function leaveSharedBudget(rawOwnerId: string): Promise<ShareState> {
  const idParsed = uuidSchema.safeParse(rawOwnerId);
  if (!idParsed.success) return { message: "Budget bersama tidak ditemukan." };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: SESSION_EXPIRED };

  const { data: deleted, error } = await supabase
    .from("budget_members")
    .delete()
    .eq("budget_owner_id", idParsed.data)
    .eq("member_id", user.id)
    .select("member_id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal keluar dari budget bersama.") };
  if (!deleted) return { message: "Kamu bukan anggota budget ini." };

  revalidateSharingPages();
  return { ok: true, message: "Kamu keluar dari budget bersama." };
}

/** Pemilik mencabut akses seorang anggota. */
export async function removeBudgetMember(rawMemberId: string): Promise<ShareState> {
  const idParsed = uuidSchema.safeParse(rawMemberId);
  if (!idParsed.success) return { message: "Anggota tidak ditemukan." };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: SESSION_EXPIRED };

  const { data: deleted, error } = await supabase
    .from("budget_members")
    .delete()
    .eq("budget_owner_id", user.id)
    .eq("member_id", idParsed.data)
    .select("member_id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal mencabut akses anggota.") };
  if (!deleted) return { message: "Anggota tidak ditemukan." };

  revalidateSharingPages();
  return { ok: true, message: "Anggota dikeluarkan dari budget bersama." };
}

/** Pemilik mengganti role anggota (viewer ↔ editor). */
export async function setMemberRole(rawMemberId: string, rawRole: string): Promise<ShareState> {
  const idParsed = uuidSchema.safeParse(rawMemberId);
  if (!idParsed.success) return { message: "Anggota tidak ditemukan." };
  const roleParsed = budgetRoleSchema.safeParse(rawRole);
  if (!roleParsed.success) return { message: "Role tidak valid." };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: SESSION_EXPIRED };

  const { data: updated, error } = await supabase
    .from("budget_members")
    .update({ role: roleParsed.data })
    .eq("budget_owner_id", user.id)
    .eq("member_id", idParsed.data)
    .select("member_id")
    .maybeSingle();

  if (error) {
    if (isMissingMigrationObject(error)) return { ok: false, message: NEEDS_EDITOR_MIGRATION };
    if (error.code === "42501") return { ok: false, message: NEEDS_EDITOR_MIGRATION };
    return { message: mapDbError(error, "Gagal mengubah role anggota.") };
  }
  if (!updated) return { message: "Anggota tidak ditemukan." };

  revalidateSharingPages();
  return {
    ok: true,
    message:
      roleParsed.data === "editor"
        ? "Role diubah: anggota bisa mengubah batas budget."
        : "Role diubah: anggota hanya bisa melihat.",
  };
}

export type SharedBudgetState =
  | { ok?: boolean; message?: string; fields?: Record<string, string> }
  | undefined;

/** Anggota role editor menyimpan batas budget (total atau per kategori) milik pemilik. */
export async function saveSharedBudget(input: {
  ownerId: string;
  month: string;
  categoryId: string | null;
  amount: number;
  rollover: boolean;
}): Promise<SharedBudgetState> {
  const ownerParsed = uuidSchema.safeParse(input.ownerId);
  if (!ownerParsed.success) return { ok: false, message: "Budget bersama tidak ditemukan." };

  const parsed = budgetSchema.safeParse({
    category_id: input.categoryId,
    month: input.month,
    amount: input.amount,
    rollover: input.rollover,
  });
  if (!parsed.success) return { ok: false, fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SESSION_EXPIRED };

  const { data, error } = await supabase.rpc("save_shared_budget", {
    p_owner_id: ownerParsed.data,
    p_month: parsed.data.month,
    p_category_id: parsed.data.category_id,
    p_amount: parsed.data.amount,
    p_rollover: parsed.data.rollover,
  });
  if (error) {
    if (isMissingMigrationObject(error)) return { ok: false, message: NEEDS_EDITOR_MIGRATION };
    return { ok: false, message: mapDbError(error, "Gagal menyimpan batas budget. Coba lagi sebentar lagi.") };
  }

  const row = rpcRows<{ status?: string }>(data)[0];
  const result = sharedBudgetSaveMessage(row?.status ?? "error");
  if (result.ok) revalidateSharingPages();
  return result;
}

/** Anggota role editor menghapus batas budget per kategori milik pemilik. */
export async function deleteSharedBudget(rawOwnerId: string, rawBudgetId: string): Promise<SharedBudgetState> {
  const ownerParsed = uuidSchema.safeParse(rawOwnerId);
  const budgetParsed = uuidSchema.safeParse(rawBudgetId);
  if (!ownerParsed.success || !budgetParsed.success) {
    return { ok: false, message: "Budget bersama tidak ditemukan." };
  }

  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SESSION_EXPIRED };

  const { data, error } = await supabase.rpc("delete_shared_budget", {
    p_owner_id: ownerParsed.data,
    p_budget_id: budgetParsed.data,
  });
  if (error) {
    if (isMissingMigrationObject(error)) return { ok: false, message: NEEDS_EDITOR_MIGRATION };
    return { ok: false, message: mapDbError(error, "Gagal menghapus batas budget. Coba lagi sebentar lagi.") };
  }
  if (data !== true) {
    return { ok: false, message: "Hanya anggota Bisa mengubah yang dapat menghapus budget kategori milik pemilik." };
  }

  revalidateSharingPages();
  return { ok: true, message: "Batas budget kategori dihapus." };
}
