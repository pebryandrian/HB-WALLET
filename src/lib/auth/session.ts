import { cache } from "react";
import { connection } from "next/server";

import { createClient } from "@/lib/supabase/server";

/**
 * Ambil user yang sedang login untuk request ini.
 *
 * - `connection()` menjaga pembacaan waktu (`Date.now()` saat validasi token)
 *   tetap di request time, bukan saat prerender.
 * - `getClaims()` memverifikasi JWT (signature + exp) secara lokal dengan JWKS
 *   dan hanya menelepon server Auth bila perlu. Subjek (`sub`) terverifikasi.
 * - `React.cache` mendeduplikasi panggilan dalam satu render (layout, halaman,
 *   dan guard anak tidak saling menunggu verifikasi berulang).
 */
export const getCurrentUser = cache(async () => {
  await connection();

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = !error ? data?.claims : null;
  const user = claims && typeof claims.sub === "string" ? { id: claims.sub, email: claims.email } : null;

  return { supabase, user };
});
