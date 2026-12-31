"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Wallet as WalletIcon } from "lucide-react";

import { BucketTemplateBreakdown } from "@/components/budget/bucket-template-preview";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { WalletTypePicker } from "@/components/wallet/wallet-type-picker";
import { cn } from "@/lib/cn";
import {
  buildBucketBudgetTemplate,
  buildBucketTotalBudget,
  type TemplateCategory,
} from "@/lib/finance/budget-template";
import type { BucketRatios } from "@/lib/finance/buckets";
import { completeOnboarding } from "@/lib/onboarding/actions";
import { applyOnboardingBudget } from "@/lib/onboarding/budget-actions";
import { createWallet } from "@/lib/wallets/actions";
import type { WalletType } from "@/types/db";

const STEPS = ["Dompet", "Kategori", "Budget"] as const;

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
  const [type, setType] = useState<WalletType>("cash");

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
        <WalletTypePicker id="onb-type" value={type} onChange={setType} />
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

function StepBudget({
  onDone,
  bucketsAvailable,
  categories,
  ratios,
}: {
  onDone: () => void;
  bucketsAvailable: boolean;
  categories: TemplateCategory[];
  ratios: BucketRatios;
}) {
  const [state, action, pending] = useActionState(applyOnboardingBudget, undefined);
  const [income, setIncome] = useState(0);
  const [total, setTotal] = useState(0);
  const [useTemplate, setUseTemplate] = useState(true);

  useEffect(() => {
    if (state?.ok) onDone();
  }, [state, onDone]);

  const templateActive = bucketsAvailable && useTemplate && income > 0;
  const needsTotal = !templateActive;

  // Pratinjau dihitung di klien dari kategori & porsi yang dikirim server —
  // rumusnya sama dengan aksi `applyOnboardingBudget` (template-service).
  const preview = useMemo(() => {
    if (!templateActive) return null;
    const plan = buildBucketBudgetTemplate({
      income,
      ratios,
      categories,
      existingCategoryIds: [],
    });
    return { plan, totalAmount: buildBucketTotalBudget(income, ratios) };
  }, [templateActive, income, ratios, categories]);

  return (
    <form action={action} className="flex flex-col gap-5">
      <div>
        <h2 className="font-display text-xl font-bold text-fg">Set budget periode ini</h2>
        <p className="mt-2 text-sm text-muted">
          Isi pemasukan bulananmu, lalu biar HB Wallet bagi budget ke kategori otomatis dengan
          aturan 50/30/20 (kebutuhan {ratios.need}% · keinginan {ratios.want}% · tabungan{" "}
          {ratios.saving}%).
        </p>
      </div>

      <Field
        label="Pemasukan bulanan"
        htmlFor="onb-income"
        error={state?.fields?.income}
        hint="Dipakai untuk menghitung template 50/30/20. Bisa dilewati."
      >
        <MoneyInput id="onb-income" name="income" defaultValue={0} placeholder="8.000.000" onChange={setIncome} />
      </Field>

      {!bucketsAvailable ? (
        <p className="rounded-xl border-2 border-border bg-block-orange px-3 py-2.5 text-xs font-semibold text-ink shadow-nb-xs">
          Template 50/30/20 belum aktif (migrasi 0014 belum diterapkan). Isi budget total manual
          dulu; nanti bisa diatur di halaman Budget.
        </p>
      ) : income > 0 ? (
        <label className="flex items-start gap-2.5 rounded-xl border-2 border-border bg-surface-2/60 px-3 py-2.5 text-xs font-medium text-fg">
          <input
            type="checkbox"
            name="use_template"
            checked={useTemplate}
            onChange={(e) => setUseTemplate(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-[var(--fg)]"
          />
          <span>
            <span className="block font-bold">Isi otomatis dengan template 50/30/20</span>
            <span className="mt-0.5 block text-muted">
              Buat batas budget tiap kategori pengeluaran aktif sesuai kelompoknya, plus budget total
              = pemasukan − tabungan.
            </span>
          </span>
        </label>
      ) : (
        <p className="rounded-xl border-2 border-dashed border-border bg-surface-2/60 px-3 py-2.5 text-xs font-medium text-muted">
          Kosongkan pemasukan untuk mengisi budget total manual saja. Template 50/30/20 membutuhkan
          angka pemasukan.
        </p>
      )}

      {preview ? (
        <div className="hb-enter rounded-xl border-2 border-border bg-surface p-3.5">
          <p className="text-xs font-bold text-fg">Pratinjau budget dari 50/30/20</p>
          <div className="mt-2">
            <BucketTemplateBreakdown
              plan={preview.plan}
              totalAmount={preview.totalAmount}
              hasTotal={false}
              ratios={ratios}
              emptyFallback="Pemasukan ini terlalu kecil untuk dibagi ke kategori (minimal Rp1.000 per kategori), atau kategori aktif belum punya kelompok 50/30/20."
            />
          </div>
        </div>
      ) : null}

      {needsTotal ? (
        <Field label="Budget total" htmlFor="onb-budget" error={state?.fields?.total_amount}>
          <MoneyInput id="onb-budget" name="total_amount" defaultValue={0} placeholder="3.000.000" onChange={setTotal} />
        </Field>
      ) : (
        <p className="rounded-xl border-2 border-border bg-block-green px-3 py-2.5 text-xs font-semibold text-ink shadow-nb-xs">
          Budget total akan dihitung dari pemasukan: {100 - ratios.saving}% × pemasukan (setelah
          sisihkan tabungan {ratios.saving}%).
        </p>
      )}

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

      <Button
        type="submit"
        size="lg"
        fullWidth
        loading={pending}
        disabled={needsTotal && total <= 0}
      >
        {useTemplate && bucketsAvailable && income > 0 ? "Buat budget dari 50/30/20" : "Simpan budget"}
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
  bucketsAvailable = false,
  categories = [],
  ratios = { need: 50, want: 30, saving: 20 },
}: {
  categoryCount: number;
  startStep?: number;
  bucketsAvailable?: boolean;
  categories?: TemplateCategory[];
  ratios?: BucketRatios;
}) {
  const [step, setStep] = useState(startStep);

  return (
    <div className="overflow-hidden rounded-card border-2 border-border bg-surface p-6 shadow-nb-lg">
      <StepDots current={step} />

      <div
        key={step}
        className={step === startStep ? undefined : "hb-step-next"}
      >
        {step === 0 ? <StepWallet onDone={() => setStep(1)} /> : null}
        {step === 1 ? (
          <StepCategories categoryCount={categoryCount} onDone={() => setStep(2)} />
        ) : null}
        {step === 2 ? (
          <StepBudget
            onDone={() => setStep(3)}
            bucketsAvailable={bucketsAvailable}
            categories={categories}
            ratios={ratios}
          />
        ) : null}
        {step === 3 ? <StepFinish /> : null}
      </div>
    </div>
  );
}
