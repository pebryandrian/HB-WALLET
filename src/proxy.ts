import { NextResponse, type NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

/** Halaman yang wajib login. */
const PROTECTED = [
  "/dashboard",
  "/onboarding",
  "/transaksi",
  "/budget",
  "/laporan",
  "/dompet",
  "/kategori",
  "/berulang",
  "/notifikasi",
  "/tujuan",
  "/utang",
  "/aset",
  "/impor",
  "/pengaturan",
];

/** Halaman yang hanya untuk tamu (sudah login → dialihkan). */
const GUEST_ONLY = ["/masuk", "/daftar"];

function matches(pathname: string, routes: string[]): boolean {
  return routes.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

export async function proxy(request: NextRequest) {
  const { response, userId } = await updateSession(request);
  const { pathname } = request.nextUrl;

  // Tamu membuka halaman terlindungi → /masuk?next=...
  if (!userId && matches(pathname, PROTECTED)) {
    const url = request.nextUrl.clone();
    url.pathname = "/masuk";
    url.search = "";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // Sudah login tapi membuka /masuk atau /daftar → /dashboard
  if (userId && matches(pathname, GUEST_ONLY)) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  // Lewati aset statis, route handler, dan file PWA
  matcher: [
    "/((?!api|auth/callback|auth/native-callback|_next/static|_next/image|favicon.ico|icons|apple-icon.png|logo.png|download|sw.js|manifest.webmanifest).*)",
  ],
};
