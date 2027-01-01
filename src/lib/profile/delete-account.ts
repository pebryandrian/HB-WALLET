import { deleteUserReceiptObjects } from "@/lib/profile/storage-cleanup";

/**
 * Penghapusan akun oleh pemiliknya sendiri.
 *
 * Dilakukan lewat REST Supabase dengan service role (hanya di server) dengan
 * urutan eksplisit supaya aman terhadap constraint:
 * - `transactions.wallet_id` / `to_wallet_id` memakai ON DELETE RESTRICT dan
 *   `transactions.category_id` memakai ON DELETE SET NULL (bertabrakan dengan
 *   CHECK "non-transfer harus punya kategori"), jadi transaksi dihapus lebih
 *   dulu sebelum dompet & kategori.
 * - Budget, notifikasi, tujuan, utang, aset, impor, langganan push, aturan berulang,
 *   dompet, kategori, keanggotaan/undangan budget, lalu profil.
 * - Terakhir akun login di Supabase Auth (admin API). Semua langkah idempoten,
 *   jadi percobaan ulang setelah gagal di tengah tetap bisa menyelesaikan.
 */
export type DeleteAccountResult = { ok: true } | { ok: false; message: string };

const GENERIC_ERROR = "Gagal menghapus akun. Coba lagi sebentar lagi.";

/** Urutan penting: transaksi harus lebih dulu dari dompet & kategori. */
const USER_TABLES = [
  "transactions",
  "budgets",
  "notifications",
  "goals",
  "debts",
  "assets",
  "imports",
  "push_subscriptions",
  "native_push_tokens",
  "recurring_rules",
  "wallets",
  "categories",
] as const;

export async function deleteAccountData({
  userId,
  url,
  adminKey,
  fetchImpl = fetch,
}: {
  userId: string;
  url: string | undefined;
  adminKey: string | undefined;
  fetchImpl?: typeof fetch;
}): Promise<DeleteAccountResult> {
  if (!url || !adminKey) {
    return {
      ok: false,
      message: "Hapus akun belum dikonfigurasi di server ini (butuh SUPABASE_SERVICE_ROLE_KEY).",
    };
  }

  const base = url.replace(/\/+$/, "");
  const encodedId = encodeURIComponent(userId);
  const headers = {
    apikey: adminKey,
    Authorization: `Bearer ${adminKey}`,
    Prefer: "return=minimal",
  };

  async function del(path: string): Promise<boolean> {
    const res = await fetchImpl(`${base}${path}`, { method: "DELETE", headers });
    // 404 = tabel opsional belum ada (migrasi belum diterapkan): tidak ada baris
    // untuk dihapus, jadi anggap selesai supaya penghapusan akun tidak tersangkut.
    return res.ok || res.status === 404;
  }

  try {
    for (const table of USER_TABLES) {
      if (!(await del(`/rest/v1/${table}?user_id=eq.${encodedId}`))) {
        return { ok: false, message: GENERIC_ERROR };
      }
    }

    // budget_members & budget_invites memakai kolom pemilik/anggota, bukan user_id.
    if (!(await del(`/rest/v1/budget_members?budget_owner_id=eq.${encodedId}`))) {
      return { ok: false, message: GENERIC_ERROR };
    }
    if (!(await del(`/rest/v1/budget_members?member_id=eq.${encodedId}`))) {
      return { ok: false, message: GENERIC_ERROR };
    }
    if (!(await del(`/rest/v1/budget_invites?owner_id=eq.${encodedId}`))) {
      return { ok: false, message: GENERIC_ERROR };
    }
    if (!(await del(`/rest/v1/profiles?id=eq.${encodedId}`))) {
      return { ok: false, message: GENERIC_ERROR };
    }

    // Foto struk di bucket privat ikut dihapus sebelum akun login ditutup.
    if (!(await deleteUserReceiptObjects({ base, userId, adminKey, fetchImpl }))) {
      return { ok: false, message: GENERIC_ERROR };
    }

    // Tutup akun login (email/password maupun Google). 404 = sudah terhapus.
    const authRes = await fetchImpl(`${base}/auth/v1/admin/users/${encodedId}`, {
      method: "DELETE",
      headers,
    });
    if (!authRes.ok && authRes.status !== 404) {
      return { ok: false, message: GENERIC_ERROR };
    }

    return { ok: true };
  } catch {
    return { ok: false, message: GENERIC_ERROR };
  }
}
