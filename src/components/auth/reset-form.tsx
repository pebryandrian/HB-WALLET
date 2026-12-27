"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

import { requestPasswordReset, type ResetState } from "./actions";

const initial: ResetState = undefined;

export function ResetForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initial);

  return (
    <form action={action} className="flex flex-col gap-4">
      {state?.ok ? (
        <p
          className="rounded-xl border-2 border-ink bg-block-green px-4 py-3 text-sm font-semibold text-ink shadow-ink-xs"
          role="status"
        >
          {state.ok}
        </p>
      ) : null}

      <Field label="Email akun" htmlFor="email" error={state?.error}>
        <Input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="kamu@contoh.com"
          required
        />
      </Field>

      <Button type="submit" size="lg" fullWidth loading={pending}>
        Kirim tautan reset
      </Button>
    </form>
  );
}
