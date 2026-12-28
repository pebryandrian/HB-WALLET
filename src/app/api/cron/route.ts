import { NextResponse, type NextRequest } from "next/server";

import { runCron } from "@/lib/cron/run-cron";

/**
 * Penjadwal harian HB Wallet — dipanggil Vercel Cron (lihat `vercel.json`).
 *
 * Keamanan: wajib `Authorization: Bearer <CRON_SECRET>` (Vercel Cron mengirim
 * header ini otomatis saat env `CRON_SECRET` diisi) atau `?token=<CRON_SECRET>`
 * untuk penjadwal eksternal. Tanpa secret yang benar endpoint menolak (401/503)
 * sehingga tidak bisa dipicu sembarang orang.
 *
 * Rute ini membaca header & env sehingga selalu berjalan di request time.
 */
export const maxDuration = 60;

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return json({ ok: false, error: "CRON_SECRET belum diisi di environment server." }, 503);
  }

  const header = request.headers.get("authorization") ?? "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const queryToken = request.nextUrl.searchParams.get("token") ?? "";
  if (bearer !== secret && queryToken !== secret) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  try {
    const result = await runCron();
    return json(result.summary, result.status);
  } catch {
    return json({ ok: false, error: "Cron gagal dijalankan." }, 500);
  }
}
