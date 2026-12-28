import { NextResponse, type NextRequest } from "next/server";

import { buildNativeAuthCallbackUrl } from "@/lib/native/platform";
import { createClient } from "@/lib/supabase/server";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Halaman perantara di Custom Tab untuk mode native: coba buka deep link
 * aplikasi otomatis, dan sediakan tombol manual bila browser menahan
 * redirect otomatis ke custom scheme.
 */
function nativeHandoffPage(target: string): NextResponse {
  const href = escapeHtml(target);
  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="0;url=${href}">
<title>Kembali ke HB Wallet</title>
<style>
body{font-family:system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#FFF6E0;color:#121212;padding:24px}
main{max-width:360px;text-align:center}
h1{font-size:20px;margin:0 0 8px}
p{font-size:14px;line-height:1.5;margin:0 0 20px}
a{display:inline-block;min-height:48px;line-height:48px;padding:0 24px;border:2px solid #121212;border-radius:14px;background:#FF6A9C;color:#121212;font-weight:700;text-decoration:none}
</style>
</head>
<body>
<main>
<h1>Kembali ke HB Wallet</h1>
<p>Login berhasil diproses. Tekan tombol di bawah bila aplikasi tidak terbuka otomatis.</p>
<a href="${href}" id="open-app">Buka aplikasi HB Wallet</a>
</main>
<script>window.location.replace("${target.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}");</script>
</body>
</html>`;
  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

/**
 * Callback OAuth (Google) & konfirmasi email. Menukar `code` jadi sesi.
 *
 * Mode `native=1` (login Google dari aplikasi Capacitor): Custom Tab tidak
 * berbagi cookie PKCE dengan WebView, jadi route ini TIDAK menukar code —
 * ia hanya meneruskan `code` ke deep link `app.hbwallet.mobile://auth/callback`
 * yang ditangkap NativeDeepLinks, lalu WebView memanggil `/auth/native-callback`
 * untuk menukar code dengan cookie PKCE miliknya. Dengan begitu cukup
 * mendaftarkan `https://<domain>/auth/callback` di Supabase Redirect URLs.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const native = searchParams.get("native") === "1";
  const nextParam = searchParams.get("next") ?? "/dashboard";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";

  if (native) {
    const failed = Boolean(searchParams.get("error_description") || searchParams.get("error")) || !code;
    return nativeHandoffPage(
      buildNativeAuthCallbackUrl({ code: failed ? null : code, next, error: failed }),
    );
  }

  if (searchParams.get("error_description") || searchParams.get("error")) {
    return NextResponse.redirect(`${origin}/masuk?error=1`);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }

  return NextResponse.redirect(`${origin}/masuk?error=1`);
}
