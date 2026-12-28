import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

// Halaman auth baca sesi (cookie) → sah untuk memblokir render.
export const instant = false;

/** Rute kelompok auth: bila sudah login, langsung ke dashboard. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (!error && data?.claims?.sub) redirect("/dashboard");

  return <>{children}</>;
}
