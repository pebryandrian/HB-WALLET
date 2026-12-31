import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";
import { buildBackup } from "@/lib/backup/export";
import { toISODate, todayOf } from "@/lib/finance/period";

/**
 * Unduh seluruh data pribadi pengguna sebagai file backup JSON
 * (`GET /api/backup`). Wajib login; tidak di-cache.
 */
export async function GET() {
  const { supabase, user } = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sesi habis. Masuk lagi lalu coba ulangi." }, { status: 401 });
  }

  try {
    const backup = await buildBackup(supabase, user.id);
    const filename = `hb-wallet-backup-${toISODate(todayOf())}.json`;
    return new NextResponse(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal membuat backup. Coba lagi sebentar lagi." },
      { status: 500 },
    );
  }
}
