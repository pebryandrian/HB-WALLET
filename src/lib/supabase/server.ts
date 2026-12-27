import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import type { Database } from "@/types/db";

/**
 * Supabase client untuk Server Component, Server Action, dan Route Handler.
 * Cookie sesi dibaca dari request; penulisan cookie hanya berhasil di Server
 * Action / Route Handler (di Server Component, middleware yang me-refresh sesi).
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Dipanggil dari Server Component — abaikan, sesi di-refresh di proxy.
          }
        },
      },
    },
  );
}
