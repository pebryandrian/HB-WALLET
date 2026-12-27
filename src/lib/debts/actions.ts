"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { mapDbError } from "@/lib/errors";
import { debtSchema, fieldErrors, uuidSchema } from "@/lib/validation";
import type { DebtKind } from "@/types/db";

export type DebtState =
  | { fields?: Record<string, string>; message?: string; ok?: boolean }
  | undefined;

const NOT_FOUND = "Catatan utang/piutang tidak ditemukan.";

function revalidateDebtPages() {
  revalidatePath("/utang");
  revalidatePath("/dashboard");
}

function parseMoney(value: FormDataEntryValue | null): number {
  const raw = typeof value === "string" ? value.replace(/[^\d-]/g, "") : "";
  return Number(raw || 0);
}

function parseDebtForm(formData: FormData) {
  return debtSchema.safeParse({
    kind: formData.get("kind") ?? "",
    counterparty: formData.get("counterparty") ?? "",
    amount: parseMoney(formData.get("amount")),
    due_date: formData.get("due_date") || null,
    note: formData.get("note") || undefined,
  });
}

export async function createDebt(_prev: DebtState, formData: FormData): Promise<DebtState> {
  const parsed = parseDebtForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { error } = await supabase.from("debts").insert({
    user_id: user.id,
    kind: parsed.data.kind as DebtKind,
    counterparty: parsed.data.counterparty,
    amount: parsed.data.amount,
    due_date: parsed.data.due_date ?? null,
    note: parsed.data.note ?? null,
    settled_at: null,
  });

  if (error) return { message: mapDbError(error, "Gagal menyimpan catatan. Coba lagi sebentar lagi.") };

  revalidateDebtPages();
  return {
    ok: true,
    message: `Catatan ${parsed.data.kind === "debt" ? "utang" : "piutang"} untuk ${parsed.data.counterparty} dibuat.`,
  };
}

export async function updateDebt(_prev: DebtState, formData: FormData): Promise<DebtState> {
  const idParsed = uuidSchema.safeParse(formData.get("id"));
  if (!idParsed.success) return { message: NOT_FOUND };

  const parsed = parseDebtForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { data: updated, error } = await supabase
    .from("debts")
    .update({
      kind: parsed.data.kind as DebtKind,
      counterparty: parsed.data.counterparty,
      amount: parsed.data.amount,
      due_date: parsed.data.due_date ?? null,
      note: parsed.data.note ?? null,
    })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal menyimpan perubahan.") };
  if (!updated) return { message: NOT_FOUND };

  revalidateDebtPages();
  return { ok: true, message: "Perubahan disimpan." };
}

export async function setDebtSettled(rawId: string, settled: boolean): Promise<DebtState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: updated, error } = await supabase
    .from("debts")
    .update({ settled_at: settled ? new Date().toISOString() : null })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal mengubah status.") };
  if (!updated) return { message: NOT_FOUND };

  revalidateDebtPages();
  return { ok: true, message: settled ? "Ditandai lunas." : "Ditandai belum lunas." };
}

export async function deleteDebt(rawId: string): Promise<DebtState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: deleted, error } = await supabase
    .from("debts")
    .delete()
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal menghapus catatan.") };
  if (!deleted) return { message: NOT_FOUND };

  revalidateDebtPages();
  return { ok: true, message: "Catatan dihapus." };
}
