import { isMissingDescriptionColumn } from "@/lib/errors";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export interface LedgerTransactionInput {
  userId: string;
  type: "expense" | "income" | "transfer";
  walletId: string;
  toWalletId?: string | null;
  categoryId?: string | null;
  amount: number;
  description: string;
  date: string;
}

/**
 * Sisipkan transaksi "sistem" (mis. setoran tujuan atau pelunasan utang) dengan
 * fallback skema lama: sebelum migrasi 0006 kolom `description` belum ada,
 * jadi deskripsi disimpan di `note`. Mengembalikan id transaksi atau error.
 */
export async function insertLedgerTransaction(
  supabase: SB,
  input: LedgerTransactionInput,
): Promise<{ id: string | null; error: unknown }> {
  const base = {
    user_id: input.userId,
    wallet_id: input.walletId,
    to_wallet_id: input.type === "transfer" ? (input.toWalletId ?? null) : null,
    category_id: input.type === "transfer" ? null : (input.categoryId ?? null),
    type: input.type,
    amount: input.amount,
    date: input.date,
  };

  const withDescription = await supabase
    .from("transactions")
    .insert({ ...base, description: input.description, note: null })
    .select("id")
    .single();

  if (withDescription.error && isMissingDescriptionColumn(withDescription.error)) {
    const legacy = await supabase
      .from("transactions")
      .insert({ ...base, note: input.description })
      .select("id")
      .single();
    return { id: legacy.data?.id ?? null, error: legacy.error };
  }

  return { id: withDescription.data?.id ?? null, error: withDescription.error };
}
