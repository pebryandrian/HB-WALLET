import { connection } from "next/server";

import { createClient } from "@/lib/supabase/server";

/**
 * Ambil user yang sedang login, dijamin berjalan di request time.
 *
 * Kenapa `await connection()`: `supabase.auth.getUser()` memeriksa masa
 * berlaku token memakai `Date.now()`. Nilai itu tidak deterministik, jadi
 * tidak boleh ikut ter-prerender (error "Blocking Route"). Menunggu
 * `connection()` lebih dulu memindahkan sisa fungsi ini ke request time.
 *
 * Catatan: `export const instant = false` TIDAK menyelesaikan error ini —
 * error tersebut berasal dari proses prerender, bukan validasi navigasi.
 */
export async function getCurrentUser() {
  await connection();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { supabase, user };
}
