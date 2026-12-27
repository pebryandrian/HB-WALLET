import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/types/db";

let client: ReturnType<typeof createBrowserClient<Database>> | undefined;

/** Supabase client sisi browser (singleton). */
export function createClient() {
  if (client) return client;

  client = createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );

  return client;
}
