"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Pencil, Sparkles } from "lucide-react";

import { Money } from "@/components/privacy/privacy-provider";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ProgressBar } from "@/components/ui/progress";
import { applyBucketBudgetTemplate, saveBucketRule, type BudgetState } from "@/lib/budgets/actions";
import { cn } from "@/lib/cn";
import type { BucketOverview as BucketOverviewData, BucketSummary } from "@/lib/finance/buckets";

type BucketKey = BucketSummary["key"];

const BUCKET_INPUTS: { key: BucketKey; label: string }[] = [
  { key: "need", label: "Kebutuhan" },
  { key: "want", label: "Keinginan" },
  { key: "saving", label: "Tabungan" },
];

const STATUS_BADGE: Record<BucketSummary["status"], string> = {
  aman: "bg-block-green text-ink",
  waspada: "bg-block-orange text-ink",
  lewat: "bg-block-red text-ink",
};

function StateMessage({ state }: { state: BudgetState }) {
  if (!state?.message) return null;
  return (
    <p
      className={cn(
        "hb-enter mt-1 rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
        state.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
      )}
      role={state.ok ? "status" : "alert"}
    >
      {state.message}
    </p>
  );
}

/** Tiga input porsi (Kebutuhan/Keinginan/Tabungan) dengan awalan id agar unik. */
function BucketRatioFields({
  ratios,
  idPrefix,
  errors,
}: {
  ratios: BucketOverviewData["ratios"];
  idPrefix: string;
  errors?: Record<string, string>;
}) {
  return (
    <>
      <div className="grid grid-cols-3 gap-2.5">
        {BUCKET_INPUTS.map(({ key, label }) => (
          <Field key={key} label={label} htmlFor={`${idPrefix}-${key}`} error={errors?.[key]}>
            <div className="relative">
              <Input
                id={`${idPrefix}-${key}`}
                name={key}
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                defaultValue={ratios[key]}
                className="pr-8"
                required
              />
              <span
                className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm font-bold text-muted"
                aria-hidden
              >
                %
              </span>
            </div>
          </Field>
        ))}
      </div>
      {errors?._form ? (
        <p className="text-xs font-medium text-danger" role="alert">
          {errors._form}
        </p>
      ) : null}
    </>
  );
}

function BucketRow({ item, income }: { item: BucketSummary; income: number }) {
  const usedPercent = income > 0 ? Math.round(item.ratio * 100) : 0;
  return (
    <li className="rounded-xl border-2 border-border bg-surface-2/60 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn("size-3 shrink-0 rounded-full border-2 border-ink", item.color)}
            aria-hidden
          />
          <p className="truncate text-sm font-bold text-fg">
            {item.label} <span className="font-semibold text-muted">· {item.percent}%</span>
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full border-2 border-border px-2 py-0.5 text-[11px] font-bold",
            STATUS_BADGE[item.status],
          )}
        >
          {usedPercent}%
        </span>
      </div>
      <p className="mt-1 text-[11px] font-medium text-muted">{item.description}</p>
      <p className="tabular mt-2 text-xs font-semibold text-fg">
        <Money amount={item.spent} />{" "}
        <span className="font-medium text-muted">dari target <Money amount={item.target} /></span>
      </p>
      <ProgressBar
        value={income > 0 ? Math.round(item.ratio * 100) : 0}
        status={item.status}
        label={`Pemakaian ${item.label}`}
        className="mt-2.5"
      />
      <p className="mt-1.5 text-[11px] font-semibold text-muted">
        {income <= 0 ? (
          "Target belum bisa dihitung — belum ada pemasukan."
        ) : item.remaining >= 0 ? (
          <>
            Sisa <Money amount={item.remaining} />
          </>
        ) : (
          <>
            Lewat <Money amount={Math.abs(item.remaining)} />
          </>
        )}
      </p>
    </li>
  );
}

/** Form ubah porsi di dalam kartu ringkasan (dibuka lewat tombol "Ubah porsi"). */
function InlineBucketRuleForm({ ratios }: { ratios: BucketOverviewData["ratios"] }) {
  const [state, action, pending] = useActionState(saveBucketRule, undefined);
  return (
    <form action={action} className="mt-4 flex flex-col gap-4 border-t-2 border-border pt-4">
      <p className="text-sm font-bold text-fg">Ubah porsi 50/30/20</p>
      <p className="-mt-2 text-xs font-medium text-muted">
        Total ketiga porsi harus tepat 100%.
      </p>
      <BucketRatioFields ratios={ratios} idPrefix="bucket-edit" errors={state?.fields} />
      <StateMessage state={state} />
      <Button type="submit" loading={pending} className="self-start">
        Simpan porsi
      </Button>
    </form>
  );
}

/** Tombol "Isi budget dari 50/30/20" — menerapkan template untuk bulan terpilih. */
function BucketBudgetTemplateButton({
  monthISO,
  disabledHint,
}: {
  monthISO: string;
  disabledHint: string | null;
}) {
  const [state, action, pending] = useActionState(applyBucketBudgetTemplate, undefined);
  return (
    <div className="mt-4 rounded-xl border-2 border-border bg-surface-2/60 p-3.5">
      <p className="text-xs font-bold text-fg">Pakai porsi ini untuk budget kategori</p>
      <p className="mt-1 text-[11px] font-medium text-muted">
        Buat batas tiap kategori pengeluaran aktif sesuai kelompoknya (dibagi rata per kelompok),
        plus budget total = pemasukan − tabungan. Budget yang sudah ada tidak ditimpa.
      </p>
      <form action={action} className="mt-2.5">
        <input type="hidden" name="month" value={monthISO} />
        <Button
          type="submit"
          loading={pending}
          disabled={disabledHint !== null}
          leading={<Sparkles aria-hidden className="size-4" />}
          className="min-h-11 w-full text-sm"
        >
          Isi budget dari 50/30/20
        </Button>
      </form>
      {disabledHint ? (
        <p className="mt-2 text-[11px] font-medium text-muted">{disabledHint}</p>
      ) : null}
      <StateMessage state={state} />
    </div>
  );
}

/**
 * Kartu aturan 50/30/20 di halaman Budget: target tiap keranjang = porsi ×
 * pemasukan periode, terpakai dari kategori pengeluaran yang sudah dipetakan.
 */
export function BucketOverviewCard({
  overview,
  ratios,
  bucketsAvailable,
}: {
  overview: BucketOverviewData;
  ratios: BucketOverviewData["ratios"];
  bucketsAvailable: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const hasIncome = overview.income > 0;

  return (
    <section
      aria-labelledby="bucket-overview-title"
      className="rounded-card border-2 border-border bg-surface p-5 shadow-nb"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold tracking-wide text-muted uppercase">Aturan 50/30/20</p>
          <h2 id="bucket-overview-title" className="mt-0.5 font-display text-base font-bold text-fg">
            Kebutuhan {ratios.need}% · Keinginan {ratios.want}% · Tabungan {ratios.saving}%
          </h2>
        </div>
        {bucketsAvailable && !editing ? (
          <Button
            variant="ghost"
            onClick={() => setEditing(true)}
            leading={<Pencil aria-hidden className="size-3.5" />}
            className="min-h-10 shrink-0 px-2.5 text-xs"
          >
            Ubah porsi
          </Button>
        ) : null}
      </div>

      {!bucketsAvailable ? (
        <p
          className="mt-3 rounded-xl border-2 border-border bg-block-orange px-3 py-2 text-xs font-semibold text-ink shadow-nb-xs"
          role="status"
        >
          Fitur 50/30/20 belum aktif. Terapkan migrasi 0014 di Supabase lalu muat ulang halaman
          ini.
        </p>
      ) : (
        <>
          <p className="mt-1 text-xs font-medium text-muted">
            {hasIncome ? (
              <>
                Dari pemasukan <Money amount={overview.income} /> di periode ini.
              </>
            ) : (
              "Catat pemasukan di periode ini supaya target tiap kelompok bisa dihitung."
            )}
          </p>

          <ul className="mt-4 space-y-3">
            {overview.items.map((item) => (
              <BucketRow key={item.key} item={item} income={overview.income} />
            ))}
          </ul>

          {overview.unassigned > 0 ? (
            <p className="mt-3 rounded-xl border-2 border-dashed border-border bg-surface-2/60 px-3 py-2.5 text-xs font-semibold text-fg">
              Belum dikelompokkan: <Money amount={overview.unassigned} />.{" "}
              <Link href="/kategori" className="underline underline-offset-2">
                Atur kelompok kategori
              </Link>{" "}
              supaya masuk ke keranjang yang tepat.
            </p>
          ) : null}

          {editing ? <InlineBucketRuleForm ratios={ratios} /> : null}
        </>
      )}
    </section>
  );
}

export { BucketBudgetTemplateButton };
