"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { fieldErrors, recurringSchema, uuidSchema } from "@/lib/validation";
import type { Frequency, TransactionType } from "@/types/db";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type RecurringState =
  | { fields?: Record<string, string>; message?: string; ok?: boolean }
  | undefined;

const NOT_FOUND = "Aturan berulang tidak ditemukan.";

function revalidateRecurringPages() {
  revalidatePath("/berulang");
  revalidatePath("/transaksi");
  revalidatePath("/dashboard");
  revalidatePath("/budget");
  revalidatePath("/laporan");
  revalidatePath("/dompet");
}

/**
 * Parse the flat form shape sent by the recurring form into the nested
 * `recurringSchema` shape. Checkbox fields are absent when unchecked.
 * Template errors are flattened (`template.amount` → `amount`) so the form
 * can look up `fields.amount`, `fields.category_id`, etc. directly.
 */
function parseRecurringForm(formData: FormData) {
  const type = formData.get("type");
  const parsed = recurringSchema.safeParse({
    name: formData.get("name") ?? "",
    template: {
      type,
      wallet_id: formData.get("wallet_id") ?? "",
      to_wallet_id: formData.get("to_wallet_id") || null,
      category_id: formData.get("category_id") || null,
      amount: Number(formData.get("amount") ?? 0),
      note: formData.get("note") || undefined,
    },
    frequency: formData.get("frequency") ?? "",
    next_run: formData.get("next_run") ?? "",
    remind_days_before: Number(formData.get("remind_days_before") ?? 1),
    auto_post: formData.get("auto_post") === "on",
    active: formData.get("active") === "on",
  });
  if (parsed.success) return parsed;

  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(fieldErrors(parsed.error))) {
    const flat = key.startsWith("template.") ? key.slice("template.".length) : key;
    if (!fields[flat]) fields[flat] = value;
  }
  return { success: false as const, fields };
}

/** Pastikan dompet & kategori yang dirujuk milik user dan sesuai jenisnya. */
async function validateReferences(
  supabase: SB,
  userId: string,
  data: {
    type: TransactionType;
    wallet_id: string;
    to_wallet_id?: string | null;
    category_id?: string | null;
  },
): Promise<{ fields?: Record<string, string> } | null> {
  const walletIds = [data.wallet_id, ...(data.to_wallet_id ? [data.to_wallet_id] : [])];
  const { data: wallets } = await supabase
    .from("wallets")
    .select("id, archived")
    .eq("user_id", userId)
    .in("id", walletIds);
  const walletMap = new Map(
    ((wallets ?? []) as { id: string; archived: boolean }[]).map((w) => [w.id, w]),
  );

  if (!walletMap.has(data.wallet_id)) return { fields: { wallet_id: "Dompet tidak ditemukan" } };
  if (walletMap.get(data.wallet_id)?.archived) {
    return { fields: { wallet_id: "Dompet sudah diarsipkan. Pilih dompet lain." } };
  }
  if (data.to_wallet_id) {
    const target = walletMap.get(data.to_wallet_id);
    if (!target) return { fields: { to_wallet_id: "Dompet tujuan tidak ditemukan" } };
    if (target.archived) return { fields: { to_wallet_id: "Dompet tujuan sudah diarsipkan." } };
  }

  if (data.type !== "transfer") {
    if (!data.category_id) return { fields: { category_id: "Pilih kategori" } };
    const { data: category } = await supabase
      .from("categories")
      .select("id, type, archived")
      .eq("id", data.category_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!category) return { fields: { category_id: "Kategori tidak ditemukan" } };
    if (category.archived) return { fields: { category_id: "Kategori sudah diarsipkan. Pilih kategori lain." } };
    if (category.type !== data.type) {
      return {
        fields: {
          category_id:
            data.type === "income" ? "Pilih kategori pemasukan" : "Pilih kategori pengeluaran",
        },
      };
    }
  }

  return null;
}

export async function createRecurringRule(
  _prev: RecurringState,
  formData: FormData,
): Promise<RecurringState> {
  const parsed = parseRecurringForm(formData);
  if (!parsed.success) return { fields: parsed.fields };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const data = parsed.data;
  const refError = await validateReferences(supabase, user.id, data.template);
  if (refError) return refError;

  const isTransfer = data.template.type === "transfer";
  const { error } = await supabase.from("recurring_rules").insert({
    user_id: user.id,
    name: data.name,
    template: {
      type: data.template.type,
      wallet_id: data.template.wallet_id,
      to_wallet_id: isTransfer ? data.template.to_wallet_id : null,
      category_id: isTransfer ? null : data.template.category_id,
      amount: data.template.amount,
      note: data.template.note ?? null,
    },
    frequency: data.frequency as Frequency,
    next_run: data.next_run,
    remind_days_before: data.remind_days_before,
    auto_post: data.auto_post,
    active: data.active,
  });

  if (error) {
    if (error.code === "23505") return { message: "Nama aturan berulang sudah dipakai." };
    return { message: "Gagal menyimpan aturan berulang. Coba lagi sebentar lagi." };
  }

  revalidateRecurringPages();
  return { ok: true, message: `Aturan "${data.name}" dibuat.` };
}

export async function updateRecurringRule(
  _prev: RecurringState,
  formData: FormData,
): Promise<RecurringState> {
  const idParsed = uuidSchema.safeParse(formData.get("id"));
  if (!idParsed.success) return { message: NOT_FOUND };

  const parsed = parseRecurringForm(formData);
  if (!parsed.success) return { fields: parsed.fields };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const data = parsed.data;
  const refError = await validateReferences(supabase, user.id, data.template);
  if (refError) return refError;

  const isTransfer = data.template.type === "transfer";
  const { data: updated, error } = await supabase
    .from("recurring_rules")
    .update({
      name: data.name,
      template: {
        type: data.template.type,
        wallet_id: data.template.wallet_id,
        to_wallet_id: isTransfer ? data.template.to_wallet_id : null,
        category_id: isTransfer ? null : data.template.category_id,
        amount: data.template.amount,
        note: data.template.note ?? null,
      },
      frequency: data.frequency as Frequency,
      next_run: data.next_run,
      remind_days_before: data.remind_days_before,
      auto_post: data.auto_post,
      active: data.active,
    })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "23505") return { message: "Nama aturan berulang sudah dipakai." };
    return { message: "Gagal menyimpan perubahan. Coba lagi sebentar lagi." };
  }
  if (!updated) return { message: NOT_FOUND };

  revalidateRecurringPages();
  return { ok: true, message: "Perubahan disimpan." };
}

export async function setRecurringRuleActive(id: string, active: boolean): Promise<RecurringState> {
  const idParsed = uuidSchema.safeParse(id);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: updated, error } = await supabase
    .from("recurring_rules")
    .update({ active })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: "Gagal mengubah status aturan berulang." };
  if (!updated) return { message: NOT_FOUND };

  revalidateRecurringPages();
  return { ok: true, message: active ? "Aturan diaktifkan." : "Aturan dijeda." };
}

export async function deleteRecurringRule(id: string): Promise<RecurringState> {
  const idParsed = uuidSchema.safeParse(id);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  // Hapus aturan; transaksi yang sudah terlanjur dibuat tetap ada
  // (transactions.recurring_id = on delete set null).
  const { data: deleted, error } = await supabase
    .from("recurring_rules")
    .delete()
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: "Gagal menghapus aturan berulang." };
  if (!deleted) return { message: NOT_FOUND };

  revalidateRecurringPages();
  return { ok: true, message: "Aturan berulang dihapus." };
}

/**
 * Jalankan aturan yang sudah jatuh tempo milik user sekarang.
 *
 * `run_due_recurring` di-hardening (REVOKE dari anon/authenticated) di migrasi
 * 0005, jadi app memanggilnya lewat service role dari server action ini —
 * tidak pernah langsung dari client. Bila service role belum diset, action
 * memberi pesan yang jelas tanpa membocorkan detail internal.
 */
export async function runRecurringNow(): Promise<RecurringState> {
  const { user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const adminKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!adminKey || !url) {
    return {
      ok: false,
      message:
        "Penjalankan otomatis belum dikonfigurasi (butuh SUPABASE_SERVICE_ROLE_KEY di server). Aturan tetap berjalan lewat pg_cron bila aktif.",
    };
  }

  try {
    const res = await fetch(`${url}/rest/v1/rpc/run_due_recurring`, {
      method: "POST",
      headers: {
        apikey: adminKey,
        Authorization: `Bearer ${adminKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_user: user.id }),
      cache: "no-store",
    });
    if (!res.ok) {
      return { ok: false, message: "Gagal menjalankan aturan berulang. Coba lagi sebentar lagi." };
    }
    const inserted = (await res.json()) as unknown;
    const count = typeof inserted === "number" ? inserted : Number(inserted) || 0;
    revalidateRecurringPages();
    return {
      ok: true,
      message:
        count > 0
          ? `${count} transaksi berulang dicatat.`
          : "Tidak ada aturan yang jatuh tempo hari ini.",
    };
  } catch {
    return { ok: false, message: "Gagal menjalankan aturan berulang. Periksa koneksi lalu coba lagi." };
  }
}
