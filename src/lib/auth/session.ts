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

export interface ViewerProfile {
  full_name: string | null;
  month_start_day: number;
  theme: string | null;
  meta: unknown;
  onboarded_at: string | null;
}

/**
 * Profil pengguna untuk layout dan halaman dalam satu request.
 *
 * Satu query yang sama dipakai bersama AppChrome (tema + guard onboarding),
 * Beranda, Budget, Statistik, Transaksi, dan Pengaturan — di-dedupe oleh
 * `React.cache` sehingga tiap halaman tidak perlu round-trip profil sendiri.
 * Melempar error bila query gagal (ditangani error boundary rute).
 */
export const getViewerProfile = cache(async (): Promise<ViewerProfile | null> => {
  const { supabase, user } = await getCurrentUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("full_name, month_start_day, theme, meta, onboarded_at")
    .eq("id", user.id)
    .maybeSingle();
  if (error) {
    throw new Error(`viewer profile: ${error.message ?? "query failed"}`);
  }

  const row = (data ?? null) as Partial<ViewerProfile> | null;
  if (!row) return null;
  return {
    full_name: row.full_name ?? null,
    month_start_day: row.month_start_day ?? 1,
    theme: row.theme ?? null,
    meta: row.meta ?? null,
    onboarded_at: row.onboarded_at ?? null,
  };
});
