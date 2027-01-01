import { deleteUserReceiptObjects } from "@/lib/profile/storage-cleanup";

/**
 * Reset seluruh data keuangan milik pengguna yang sedang login tanpa menghapus
 * akunnya.
 *
 * Urutan penghapusan sama seperti hapus akun:
 * - transaksi harus dihapus sebelum dompet & kategori (ON DELETE RESTRICT);
 * - budget, notifikasi, tujuan, utang, aset, impor, aturan berulang, dompet,
 *   kategori, lalu keanggotaan/undangan budget bersama;
 * - profil (tema, tanggal gajian, preferensi notifikasi), langganan push, dan
 *   akun login TIDAK disentuh;
 * - terakhir kategori bawaan dibuat ulang lewat RPC `seed_default_categories`.
 *
 * Semua langkah idempoten sehingga percobaan ulang setelah gagal di tengah
 * tetap aman.
 */
export type ResetFinancialDataResult = { ok: true } | { ok: false; message: string };

const GENERIC_ERROR = "Gagal mereset data. Coba lagi sebentar lagi.";

/** Urutan penting: transaksi lebih dulu dari dompet & kategori. */
const RESET_TABLES = [
  "transactions",
  "budgets",
  "notifications",
  "goals",
  "debts",
  "assets",
  "imports",
  "recurring_rules",
  "wallets",
  "categories",
] as const;

export async function resetFinancialData({
  userId,
  url,
  adminKey,
  fetchImpl = fetch,
}: {
  userId: string;
  url: string | undefined;
  adminKey: string | undefined;
  fetchImpl?: typeof fetch;
}): Promise<ResetFinancialDataResult> {
  if (!url || !adminKey) {
    return {
      ok: false,
      message: "Reset data belum dikonfigurasi di server ini (butuh SUPABASE_SERVICE_ROLE_KEY).",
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
    // 404 = tabel opsional belum ada (migrasi belum diterapkan): anggap selesai.
    return res.ok || res.status === 404;
  }

  try {
    // Foto struk di bucket privat ikut dibersihkan lebih dulu; aman diulang
    // dan tidak menyentuh objek di luar folder pengguna.
    if (!(await deleteUserReceiptObjects({ base, userId, adminKey, fetchImpl }))) {
      return { ok: false, message: GENERIC_ERROR };
    }

    for (const table of RESET_TABLES) {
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

    // Kategori bawaan dibuat ulang supaya pengguna bisa langsung mencatat.
    const seedRes = await fetchImpl(`${base}/rest/v1/rpc/seed_default_categories`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ p_user: userId }),
    });
    if (!seedRes.ok) return { ok: false, message: GENERIC_ERROR };

    return { ok: true };
  } catch {
    return { ok: false, message: GENERIC_ERROR };
  }
}
