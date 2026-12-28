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
  // `getClaims()` memverifikasi JWT (signature + exp) secara lokal dengan JWKS
  // dan hanya menelepon server Auth bila perlu. getUser() selalu round-trip ke
  // server Auth, padahal proxy sudah memverifikasinya di request yang sama.
  // Subjek (`sub`) diverifikasi dari token bertanda tangan — tidak bisa dipalsukan.
  const { data, error } = await supabase.auth.getClaims();
  const claims = !error ? data?.claims : null;
  const user = claims && typeof claims.sub === "string" ? { id: claims.sub, email: claims.email } : null;

  return { supabase, user };
}
