import { NextResponse } from "next/server";

/**
 * Pemanasan ringan saat splash tampil (dipanggil AppLaunch): menyentuh
 * endpoint publik JWKS Supabase supaya koneksi TLS dan cache kunci di instance
 * fungsi sudah hangat sebelum halaman pertama memverifikasi sesi.
 * Tidak membaca/menulis data pengguna dan tidak butuh autentikasi.
 */
export const maxDuration = 10;

let warmedAt = 0;

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (url && Date.now() - warmedAt > 60_000) {
    warmedAt = Date.now();
    try {
      await fetch(`${url.replace(/\/+$/, "")}/auth/v1/.well-known/jwks.json`, {
        cache: "no-store",
      });
    } catch {
      // best-effort
    }
  }
  return new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}
