import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import type { Database } from "@/types/db";

/**
 * Segarkan sesi Supabase di setiap request lewat proxy.
 * Cookie sesi ditulis ulang di response supaya token tetap panjang umurnya.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // PENTING: jangan sisipkan kode di antara createServerClient dan pemanggilan
  // auth di bawah. `getClaims()` memverifikasi JWT secara lokal dengan JWKS
  // (signing key asimetris Supabase saat ini) dan hanya memanggil server Auth
  // bila perlu — jauh lebih cepat dari `getUser()` yang selalu round-trip.
  const { data, error } = await supabase.auth.getClaims();
  const claims = !error ? data?.claims : null;
  const userId = claims && typeof claims.sub === "string" ? claims.sub : null;

  return { response, userId };
}
