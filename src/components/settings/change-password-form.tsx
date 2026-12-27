"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { changePassword } from "@/lib/profile/actions";

export function ChangePasswordForm() {
  const router = useRouter();
  const [state, action, pending] = useActionState(changePassword, undefined);

  useEffect(() => {
    if (state?.ok) {
      const timer = setTimeout(() => router.push("/pengaturan"), 1200);
      return () => clearTimeout(timer);
    }
  }, [state, router]);

  return (
    <form action={action} className="flex flex-col gap-4">
      <Field
        label="Password baru"
        htmlFor="new-password"
        error={state?.fields?.password}
        hint="Minimal 8 karakter, ada huruf dan angka."
      >
        <Input
          id="new-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </Field>
      <Field label="Ulangi password baru" htmlFor="confirm-password" error={state?.fields?.confirm}>
        <Input
          id="confirm-password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </Field>
      {state?.message ? (
        <p
          className={
            state.ok
              ? "rounded-xl border-2 border-ink bg-block-green px-3 py-2 text-xs font-semibold text-ink shadow-ink-xs"
              : "rounded-xl border-2 border-ink bg-block-red px-3 py-2 text-xs font-semibold text-block-danger shadow-ink-xs"
          }
          role={state.ok ? "status" : "alert"}
        >
          {state.message}
        </p>
      ) : null}
      <Button type="submit" size="lg" fullWidth loading={pending}>
        Simpan password baru
      </Button>
    </form>
  );
}
