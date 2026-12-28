import { NextResponse } from "next/server";

import release from "@/lib/release-info.json";

/**
 * Info rilis APK terbaru untuk pembaruan otomatis di aplikasi Android native.
 * Dibaca oleh `NativeAppUpdate` (dalam WebView) untuk membandingkan versionCode
 * aplikasi terpasang dengan rilis terbaru di halaman /unduh.
 */
export function GET() {
  return NextResponse.json(
    {
      versionName: release.versionName,
      versionCode: release.versionCode,
      fileName: release.fileName,
      sizeBytes: release.sizeBytes,
      sha256: release.sha256,
      releasedAt: release.releasedAt,
      apkUrl: `/download/${release.fileName}`,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
