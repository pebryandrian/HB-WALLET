/**
 * Pembersihan foto struk milik pengguna dari Supabase Storage lewat REST
 * service role. Dipakai saat reset data keuangan dan hapus akun supaya tidak
 * ada foto struk yatim yang tertinggal di bucket privat `receipts`.
 *
 * Semua objek pengguna berada di folder `<user_id>/` (satu file per transaksi).
 * Bucket yang belum dibuat (migrasi 0017 belum diterapkan) dianggap sudah
 * bersih supaya reset/hapus akun tetap jalan.
 */

export const RECEIPTS_BUCKET = "receipts";
const PAGE_LIMIT = 1000;
const MAX_PAGES = 20;

export async function deleteUserReceiptObjects({
  base,
  userId,
  adminKey,
  fetchImpl = fetch,
  bucket = RECEIPTS_BUCKET,
}: {
  /** URL Supabase tanpa garis miring akhir. */
  base: string;
  userId: string;
  adminKey: string;
  fetchImpl?: typeof fetch;
  bucket?: string;
}): Promise<boolean> {
  const headers = {
    apikey: adminKey,
    Authorization: `Bearer ${adminKey}`,
  };
  const paths: string[] = [];

  try {
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const listRes = await fetchImpl(`${base}/storage/v1/object/list/${bucket}`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          prefix: userId,
          limit: PAGE_LIMIT,
          offset: page * PAGE_LIMIT,
          sortBy: { column: "name", order: "asc" },
        }),
      });
      // 404/400: bucket belum ada atau belum dibuat -> tidak ada yang perlu dihapus.
      if (listRes.status === 404 || listRes.status === 400) return true;
      if (!listRes.ok) return false;

      let rawText = "";
      try {
        rawText = await listRes.text();
      } catch {
        rawText = "";
      }
      let items: unknown = [];
      if (rawText) {
        try {
          items = JSON.parse(rawText) as unknown;
        } catch {
          items = [];
        }
      }
      if (!Array.isArray(items)) break;
      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        const entry = item as { name?: unknown; id?: unknown };
        // Folder ditandai id null; hanya file yang dihapus.
        if (typeof entry.name !== "string" || !entry.name || !entry.id) continue;
        paths.push(`${userId}/${entry.name}`);
      }
      if (items.length < PAGE_LIMIT) break;
    }

    if (paths.length === 0) return true;

    const removeRes = await fetchImpl(`${base}/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: paths }),
    });
    return removeRes.ok || removeRes.status === 404 || removeRes.status === 400;
  } catch {
    return false;
  }
}
