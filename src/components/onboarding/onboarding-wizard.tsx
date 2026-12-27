"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check, Wallet as WalletIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { saveTotalBudget } from "@/lib/budgets/actions";
import { cn } from "@/lib/cn";
import { completeOnboarding } from "@/lib/onboarding/actions";
import { createWallet } from "@/lib/wallets/actions";
import { WALLET_TYPE_HINT, WALLET_TYPE_LABEL } from "@/lib/wallets/types";
import type { WalletType } from "@/types/db";

const STEPS = ["Dompet", "Kategori", "Budget"] as const;
const WALLET_TYPES = Object.keys(WALLET_TYPE_LABEL) as WalletType[];

function StepDots({ current }: { current: number }) {
  return (
    <ol className="mb-7 flex items-start gap-2" aria-label={`Langkah ${current + 1} dari 3`}>
      {STEPS.map((label, i) => (
        <li key={label} className="flex flex-1 items-center gap-2">
          <span
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-full border-2 text-xs font-bold transition",
              i < current && "border-ink bg-block-green text-ink",
              i === current && "border-ink bg-accent text-ink shadow-ink-xs",
              i > current && "border-border bg-surface text-muted",
            )}
            aria-current={i === current ? "step" : undefined}
          >
            {i < current ? <Check aria-hidden className="size-3.5 stroke-[3]" /> : i + 1}
          </span>
          <span
            className={cn(
              "text-xs font-semibold",
              i === current ? "text-fg" : "text-muted",
            )}
          >
            {label}
          </span>
          {i < STEPS.length - 1 ? <span className="h-0.5 flex-1 rounded-full bg-border" /> : null}
        </li>
      ))}
    </ol>
  );
}

function StepWallet({ onDone }: { onDone: () => void }) {
  const [state, action, pending] = useActionState(createWallet, undefined);

  useEffect(() => {
    if (state?.ok) onDone();
  }, [state, onDone]);

  return (
    <form action={action} className="flex flex-col gap-5">
      <div>
        <h2 className="font-display text-xl font-bold text-fg">Buat dompet pertama</h2>
        <p className="mt-2 text-sm text-muted">
          Mulai dari yang paling sering kamu pakai. Bisa tambah dompet lain nanti.
        </p>
      </div>

      <Field label="Nama dompet" htmlFor="onb-name">
        <Input
          id="onb-name"
          name="name"
          placeholder="Contoh: BCA, GoPay, Tunai"
          maxLength={40}
          required
          autoFocus
        />
      </Field>

      <Field label="Jenis" htmlFor="onb-type">
        <Select id="onb-type" name="type" defaultValue="cash">
          {WALLET_TYPES.map((t) => (
            <option key={t} value={t}>
              {WALLET_TYPE_LABEL[t]} — {WALLET_TYPE_HINT[t]}
            </option>
          ))}
        </Select>
      </Field>

      <Field
        label="Saldo saat ini"
        htmlFor="onb-saldo"
        hint="Kalau tidak yakin, isi perkiraan saja. Bisa diubah nanti."
      >
        <MoneyInput id="onb-saldo" name="initial_balance" defaultValue={0} allowNegative />
      </Field>

      {state?.message && !state.ok ? (
        <p
          className="rounded-xl border-2 border-ink bg-block-red px-3 py-2 text-xs font-semibold text-block-danger shadow-ink-xs"
          role="alert"
        >
          {state.message}
        </p>
      ) : null}

      <Button type="submit" size="lg" fullWidth loading={pending} leading={<WalletIcon className="size-4" />}>
        Simpan &amp; lanjut
      </Button>
    </form>
  );
}

function StepCategories({
  categoryCount,
  onDone,
}: {
  categoryCount: number;
  onDone: () => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="font-display text-xl font-bold text-fg">Kategori sudah siap</h2>
        <p className="mt-2 text-sm text-muted">
          Kami buatkan {categoryCount} kategori bawaan biar kamu bisa langsung mencatat. Mau
          menyesuaikan?
        </p>
      </div>

      <ul className="space-y-2.5 text-sm">
        {["Makan & Minum", "Transport", "Belanja", "Tagihan", "Hiburan", "Kesehatan", "…"].map(
          (name) => (
            <li
              key={name}
              className="flex items-center gap-2 rounded-xl border-2 border-border bg-surface px-3 py-2 font-medium text-fg shadow-nb-xs"
            >
              <Check aria-hidden className="size-4 stroke-[3] text-positive" />
              {name}
            </li>
          ),
        )}
      </ul>

      <Link
        href="/kategori"
        className="text-center text-sm font-bold text-fg underline decoration-2 underline-offset-2"
      >
        Ubah kategori
      </Link>

      <Button type="button" size="lg" fullWidth onClick={onDone} leading={<ArrowRight className="size-4" />}>
        Lanjut
      </Button>
    </div>
  );
}

function StepBudget({ onDone }: { onDone: () => void }) {
  const [state, action, pending] = useActionState(saveTotalBudget, undefined);

  useEffect(() => {
    if (state?.ok) onDone();
  }, [state, onDone]);

  return (
    <form action={action} className="flex flex-col gap-5">
      <div>
        <h2 className="font-display text-xl font-bold text-fg">Set budget periode ini</h2>
        <p className="mt-2 text-sm text-muted">
          Batas total pengeluaran sampai tanggal gajian. Nanti HB Wallet hitung jatah harianmu.
        </p>
      </div>

      <Field label="Budget total" htmlFor="onb-budget" error={state?.fields?.amount}>
        <MoneyInput id="onb-budget" name="amount" defaultValue={0} placeholder="3.000.000" />
      </Field>

      <label className="flex items-start gap-2.5 text-xs font-medium text-muted">
        <input type="checkbox" name="rollover" className="mt-0.5 size-4 shrink-0 accent-[var(--fg)]" />
        <span>Bawa sisa budget ke periode berikutnya (kalau ada sisa).</span>
      </label>

      {state?.message && !state.ok ? (
        <p
          className="rounded-xl border-2 border-ink bg-block-red px-3 py-2 text-xs font-semibold text-block-danger shadow-ink-xs"
          role="alert"
        >
          {state.message}
        </p>
      ) : null}

      <Button type="submit" size="lg" fullWidth loading={pending}>
        Simpan budget
      </Button>
      <Button type="button" variant="ghost" fullWidth onClick={onDone}>
        Atur nanti saja
      </Button>
    </form>
  );
}

function StepFinish() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="font-display text-xl font-bold text-fg">Siap dipakai 🎉</h2>
        <p className="mt-2 text-sm text-muted">
          Dompet dan kategori sudah siap. Tombol + di bawah siap mencatat transaksi pertamamu.
        </p>
      </div>

      <form action={completeOnboarding}>
        <Button type="submit" size="lg" fullWidth leading={<Check className="size-4" />}>
          Masuk ke beranda
        </Button>
      </form>
    </div>
  );
}

export function OnboardingWizard({
  categoryCount,
  startStep = 0,
}: {
  categoryCount: number;
  startStep?: number;
}) {
  const [step, setStep] = useState(startStep);

  return (
    <div className="overflow-hidden rounded-card border-2 border-border bg-surface p-6 shadow-nb-lg">
      <StepDots current={step} />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          initial={{ opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -28 }}
          transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
        >
          {step === 0 ? <StepWallet onDone={() => setStep(1)} /> : null}
          {step === 1 ? (
            <StepCategories categoryCount={categoryCount} onDone={() => setStep(2)} />
          ) : null}
          {step === 2 ? <StepBudget onDone={() => setStep(3)} /> : null}
          {step === 3 ? <StepFinish /> : null}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
