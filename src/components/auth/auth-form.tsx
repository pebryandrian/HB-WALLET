"use client";

import { useSearchParams } from "next/navigation";
import { useActionState, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { EASE_OUT } from "@/lib/motion";
import { isNativeApp, nativePlatform } from "@/lib/native/platform";
import { signIn, signInWithGoogle, signUp, type AuthState } from "@/lib/auth/actions";

import { AuthShell } from "./auth-shell";
import { AuthLink, GoogleIcon } from "./auth-parts";

const initialState: AuthState = undefined;

export function AuthForm({ mode }: { mode: "masuk" | "daftar" }) {
  const params = useSearchParams();
  const next = params.get("next") ?? "/dashboard";
  // Detail error mentah dari Supabase sengaja tidak pernah ditampilkan.
  const hasUrlError = Boolean(params.get("error") || params.get("google"));
  const justDeleted = params.get("dihapus") === "1";
  const [state, action, pending] = useActionState(mode === "masuk" ? signIn : signUp, initialState);
  const [googleState, googleAction, googlePending] = useActionState(signInWithGoogle, undefined);
  const [nativeGoogleError, setNativeGoogleError] = useState<string | null>(null);
  const [nativeGooglePending, setNativeGooglePending] = useState(false);
  const native = isNativeApp();
  // iOS App Store (Guideline 4.8): aplikasi yang menawarkan login pihak ketiga
  // (Google) wajib menyediakan Sign in with Apple atau alternatif setara.
  // Di aplikasi iOS native, tombol Google disembunyikan; pengguna memakai
  // email + password atau login lewat web (Safari) yang didukung penuh.
  const hideGoogleOnIos = native && nativePlatform() === "ios";

  /**
   * Di aplikasi native, URL OAuth dari server action dibuka lewat Browser
   * plugin (Custom Tab / SFSafariViewController) dan sesi dikembalikan lewat
   * deep link `app.hbwallet.mobile://auth/callback` (lihat NativeDeepLinks).
   */
  async function handleGoogleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (!native) return;
    event.preventDefault();
    if (nativeGooglePending) return;
    setNativeGoogleError(null);
    setNativeGooglePending(true);
    try {
      const data = new FormData();
      data.set("next", next);
      data.set("native", "1");
      const res = await signInWithGoogle(undefined, data);
      if (res?.url) {
        const { Browser } = await import("@capacitor/browser");
        await Browser.open({ url: res.url });
      } else {
        setNativeGoogleError(res?.error ?? "Gagal menghubungi Google. Coba lagi ya.");
      }
    } catch {
      setNativeGoogleError("Gagal menghubungi Google. Coba lagi ya.");
    } finally {
      setNativeGooglePending(false);
    }
  }

  const isMasuk = mode === "masuk";

  return (
    <AuthShell
      title={isMasuk ? "Selamat datang lagi" : "Kenalan dulu, yuk"}
      subtitle={isMasuk ? "Masuk biar catatan uangmu tetap dekat." : "Buat akun gratis, datanya cuma untukmu."}
      footer={
        isMasuk ? (
          <>
            Belum punya akun? <AuthLink href="/daftar">Daftar</AuthLink>
            <span className="mx-auto mt-1.5 block text-xs">
              Pakai HP Android? <AuthLink href="/unduh">Unduh aplikasinya</AuthLink>
            </span>
          </>
        ) : (
          <span>
            Sudah punya akun? <AuthLink href="/masuk">Masuk</AuthLink> · Dengan mendaftar kamu
            setuju pada{" "}
            <AuthLink href="/privasi">Kebijakan Privasi</AuthLink>.
          </span>
        )
      }
    >
    <>
      {justDeleted && isMasuk ? (
        <p
          className="mb-4 rounded-xl border-2 border-ink bg-block-green px-4 py-3 text-sm font-semibold text-ink shadow-ink-xs"
          role="status"
        >
          Akunmu sudah dihapus. Sampai jumpa lagi!
        </p>
      ) : null}
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="next" value={next} />

        <AnimatePresence initial={false} mode="wait">
          {hasUrlError ? (
            <motion.p
              key="url-error"
              initial={{ opacity: 0, height: 0, y: -4 }}
              animate={{ opacity: 1, height: "auto", y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
              className="overflow-hidden rounded-xl border-2 border-ink bg-block-red px-4 py-3 text-sm font-semibold text-block-danger shadow-ink-xs"
              role="alert"
            >
              Gagal masuk. Coba lagi ya.
            </motion.p>
          ) : state?.message ? (
            <motion.p
              key="state-message"
              initial={{ opacity: 0, height: 0, y: -4 }}
              animate={{ opacity: 1, height: "auto", y: 0 }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
              className="overflow-hidden rounded-xl border-2 border-ink bg-accent px-4 py-3 text-sm font-semibold text-ink shadow-ink-xs"
              role="status"
            >
              {state.message}
            </motion.p>
          ) : null}
        </AnimatePresence>

        {!isMasuk ? (
          <Field label="Nama panggilan" htmlFor="full_name" error={state?.fields?.full_name}>
            <Input
              id="full_name"
              name="full_name"
              autoComplete="name"
              placeholder="Hasna"
              maxLength={80}
              required
            />
          </Field>
        ) : null}

        <Field label="Email" htmlFor="email" error={state?.fields?.email}>
          <Input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="hasna@contoh.com"
            required
          />
        </Field>

        <Field
          label="Password"
          htmlFor="password"
          error={state?.fields?.password}
          hint={isMasuk ? undefined : "Minimal 8 karakter, ada huruf dan angka."}
        >
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={isMasuk ? "current-password" : "new-password"}
            minLength={isMasuk ? undefined : 8}
            required
          />
        </Field>

        <Button type="submit" size="lg" fullWidth loading={pending}>
          {isMasuk ? "Masuk" : "Buat akun"}
        </Button>

        {isMasuk ? (
          <div className="text-center text-sm">
            <AuthLink href="/lupa-password">Lupa password?</AuthLink>
          </div>
        ) : null}
      </form>

      {hideGoogleOnIos ? null : (
        <>
          <div className="my-5 flex items-center gap-3 text-xs text-muted">
            <span className="h-0.5 flex-1 rounded-full bg-border" />
            <span className="font-semibold">atau</span>
            <span className="h-0.5 flex-1 rounded-full bg-border" />
          </div>

          <form action={googleAction} onSubmit={(e) => void handleGoogleSubmit(e)}>
            <input type="hidden" name="next" value={next} />
            <Button
              type="submit"
              variant="secondary"
              size="lg"
              fullWidth
              leading={<GoogleIcon />}
              loading={native ? nativeGooglePending : googlePending}
            >
              Lanjut dengan Google
            </Button>
            <AnimatePresence initial={false}>
              {nativeGoogleError || googleState?.error ? (
                <motion.p
                  key="google-error"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: EASE_OUT }}
                  className="mt-2 overflow-hidden text-center text-xs font-semibold text-danger"
                  role="alert"
                >
                  {nativeGoogleError ?? googleState?.error}
                </motion.p>
              ) : null}
            </AnimatePresence>
          </form>
        </>
      )}
    </>
    </AuthShell>
  );
}
