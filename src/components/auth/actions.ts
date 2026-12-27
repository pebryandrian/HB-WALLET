"use server";

import { z } from "zod";

import { requestOrigin } from "@/lib/auth/origin";
import { createClient } from "@/lib/supabase/server";

export type ResetState = { ok?: string; error?: string } | undefined;

const schema = z.object({ email: z.email("Email tidak valid").trim().toLowerCase() });

export async function requestPasswordReset(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const parsed = schema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await requestOrigin()}/auth/callback?next=/pengaturan/ubah-password`,
  });

  if (error) return { error: "Gagal mengirim email reset. Coba lagi sebentar lagi." };

  return { ok: "Cek emailmu — kami kirim tautan untuk membuat password baru." };
}
