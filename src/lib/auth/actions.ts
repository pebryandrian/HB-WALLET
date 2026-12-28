"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import { requestOrigin } from "@/lib/auth/origin";
import { fieldErrors, signInSchema, signUpSchema } from "@/lib/validation";

export type AuthState = { fields?: Record<string, string>; message?: string } | undefined;

/**
 * Aksi masuk dengan Google. Di browser biasa, server action langsung
 * me-redirect ke halaman Google. Di aplikasi native (Capacitor), server
 * mengembalikan URL OAuth agar bisa dibuka lewat Browser plugin (Custom Tab /
 * SFSafariViewController) dan sesi dikembalikan lewat deep link
 * `app.hbwallet.mobile://auth/callback`; lihat `NativeDeepLinks`.
 */
export type GoogleAuthState = { error?: string; url?: string } | undefined;

function safeNext(next: FormDataEntryValue | null): string | null {
  const value = typeof next === "string" ? next : "";
  return value.startsWith("/") && !value.startsWith("//") ? value : null;
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    const msg = error.message.toLowerCase();

    if (msg.includes("email not confirmed")) {
      return {
        message:
          "Emailmu belum dikonfirmasi. Cek kotak masuk untuk tautan konfirmasi, lalu coba masuk lagi.",
      };
    }
    if (msg.includes("invalid")) {
      return { message: "Email atau password salah. Coba lagi ya." };
    }
    if (msg.includes("rate limit") || msg.includes("too many")) {
      return {
        message: "Terlalu banyak percobaan masuk. Tunggu sebentar, lalu coba lagi.",
      };
    }
    return { message: "Gagal masuk. Coba sebentar lagi." };
  }

  // Layout (app) mengurus onboarding bila belum selesai.
  revalidatePath("/", "layout");
  redirect(safeNext(formData.get("next")) ?? "/dashboard");
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = signUpSchema.safeParse({
    full_name: formData.get("full_name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const supabase = await createClient();
  const origin = await requestOrigin();

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.full_name },
      emailRedirectTo: `${origin}/auth/callback?next=/onboarding`,
    },
  });

  if (error) {
    const msg = error.message.toLowerCase();
    const code = (error as { code?: string }).code ?? "";

    // Supabase free tier memakai SMTP bawaan dengan kuota ±2 email/jam.
    // Ini penyebab paling sering saat pengembangan.
    if (
      code === "over_email_send_rate_limit" ||
      msg.includes("rate limit") ||
      msg.includes("email rate")
    ) {
      return {
        message:
          "Kuota kirim email Supabase habis (maksimal ±2 email per jam di paket gratis). " +
          "Matikan 'Confirm email' di Supabase → Authentication → Email, atau tunggu 1 jam.",
      };
    }
    if (msg.includes("already") || code === "user_already_exists") {
      return { message: "Email ini sudah terdaftar. Coba masuk saja." };
    }
    if (msg.includes("password")) {
      return { message: "Password terlalu lemah. Pakai minimal 8 karakter berisi huruf dan angka." };
    }
    if (msg.includes("signups not allowed") || code === "signup_disabled") {
      return { message: "Pendaftaran sedang ditutup di project Supabase ini." };
    }
    return { message: "Gagal daftar. Coba lagi sebentar lagi." };
  }

  // Bila "Confirm email" dimatikan di Supabase, sesi langsung aktif.
  if (data.session) {
    revalidatePath("/", "layout");
    redirect("/onboarding");
  }

  return {
    message:
      "Hampir jadi! Cek emailmu untuk konfirmasi akun. Setelah itu masuk lagi ya.",
  };
}

/**
 * Dipakai di form <form action={signInWithGoogle}>.
 * Signature `(prev, formData)` supaya cocok dengan useActionState, tetapi juga
 * aman dipanggil sebagai `action={signInWithGoogle}` di form biasa.
 */
export async function signInWithGoogle(
  _prev: { error?: string; url?: string } | FormData | undefined,
  formData?: FormData,
): Promise<{ error?: string; url?: string } | undefined> {
  const data = formData ?? (_prev instanceof FormData ? _prev : undefined);
  const next = safeNext(data?.get("next") ?? null) ?? "/dashboard";
  const native = data?.get("native") === "1";

  const supabase = await createClient();
  const origin = await requestOrigin();

  // Di aplikasi native, redirect OAuth tetap ke HTTPS /auth/callback?native=1
  // (sudah diizinkan di Supabase untuk login web). Route itu tidak menukar code
  // di Custom Tab (cookie PKCE ada di WebView), melainkan meneruskan code ke
  // deep link app.hbwallet.mobile://auth/callback agar WebView yang menukarnya
  // lewat /auth/native-callback. Tidak bergantung pada allowlist custom scheme.
  const redirectTo = native
    ? `${origin}/auth/callback?native=1&next=${encodeURIComponent(next)}`
    : `${origin}/auth/callback?next=${encodeURIComponent(next)}`;

  const { data: oauth, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      skipBrowserRedirect: native,
      queryParams: { prompt: "select_account" },
    },
  });

  if (error || !oauth.url) {
    return { error: "Gagal menghubungi Google. Coba lagi ya." };
  }

  if (native) return { url: oauth.url };
  redirect(oauth.url);
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/masuk");
}

/** Alias untuk form tanpa state (mis. tombol keluar di pengaturan). */
export const signOutAction = signOut;
