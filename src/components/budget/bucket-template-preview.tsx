"use client";

import { useActionState, useState } from "react";
import { Eye, Sparkles } from "lucide-react";

import { Money } from "@/components/privacy/privacy-provider";
import { Button } from "@/components/ui/button";
import { applyBucketBudgetTemplate } from "@/lib/budgets/actions";
import type { BudgetState } from "@/lib/budgets/types";
import { cn } from "@/lib/cn";
import { BUCKET_KEYS, BUCKET_META, type BucketRatios } from "@/lib/finance/buckets";
import type { TemplatePlan } from "@/lib/finance/budget-template";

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

/**
 * Rincian template 50/30/20 yang akan dibuat (dipakai di pratinjau halaman
 * Budget dan di langkah Budget onboarding). Nominal memakai `<Money>` agar
 * mengikuti mode privasi.
 */
export function BucketTemplateBreakdown({
  plan,
  totalAmount,
  hasTotal,
  ratios,
  emptyFallback,
}: {
  plan: TemplatePlan;
  totalAmount: number;
  hasTotal: boolean;
  ratios: BucketRatios;
  /** Pesan pengganti bila tidak ada yang bisa dibuat (default: pesan baku). */
  emptyFallback?: string;
}) {
  const nothingToCreate = plan.entries.length === 0 && totalAmount <= 0;
  const grouped = BUCKET_KEYS.map((key) => ({
    key,
    meta: BUCKET_META[key],
    entries: plan.entries.filter((entry) => entry.bucket === key),
  })).filter((group) => group.entries.length > 0);

  if (nothingToCreate) {
    return (
      <p className="text-[11px] font-medium text-muted">
        {emptyFallback ??
          (plan.skippedExisting.length > 0
            ? "Semua kategori berkelompok sudah punya budget di periode ini dan budget total juga sudah ada. Tidak ada yang perlu dibuat."
            : plan.skippedSmall.length > 0
              ? "Nominal per kategori di bawah Rp1.000. Tambah pemasukan atau ubah porsi dulu."
              : plan.withoutBucket.length > 0
                ? "Kategori aktif belum punya kelompok 50/30/20. Atur di halaman Kategori dulu."
                : "Belum ada kategori pengeluaran aktif untuk template ini.")}
      </p>
    );
  }

  return (
    <>
      <div className="space-y-3">
        {grouped.map((group) => (
          <div key={group.key}>
            <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-muted uppercase">
              <span className={cn("size-2.5 rounded-full border-2 border-ink", group.meta.color)} aria-hidden />
              {group.meta.label} · {ratios[group.key]}%
            </p>
            <ul className="mt-1.5 space-y-1">
              {group.entries.map((entry) => (
                <li key={entry.categoryId} className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold text-fg">{entry.name}</span>
                  <span className="tabular shrink-0 font-bold text-fg">
                    <Money amount={entry.amount} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="mt-3 space-y-1 border-t-2 border-border pt-2.5 text-xs">
        {plan.entries.length > 0 ? (
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-muted">Jumlah budget kategori</span>
            <span className="tabular font-bold text-fg">
              <Money amount={plan.entries.reduce((sum, entry) => sum + entry.amount, 0)} />
            </span>
          </div>
        ) : null}
        {totalAmount > 0 ? (
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-fg">Budget total (pemasukan − tabungan)</span>
            <span className="tabular font-bold text-fg">
              <Money amount={totalAmount} />
            </span>
          </div>
        ) : hasTotal ? (
          <p className="text-[11px] font-medium text-muted">
            Budget total periode ini sudah ada — tidak diubah.
          </p>
        ) : null}
      </div>

      {plan.skippedExisting.length > 0 ? (
        <p className="mt-2 text-[11px] font-medium text-muted">
          Dilewati karena sudah punya budget: {plan.skippedExisting.map((c) => c.name).join(", ")}.
        </p>
      ) : null}
      {plan.withoutBucket.length > 0 ? (
        <p className="mt-1.5 text-[11px] font-medium text-muted">
          Belum punya kelompok (tidak dibuat): {plan.withoutBucket.map((c) => c.name).join(", ")}.
          Atur di halaman Kategori.
        </p>
      ) : null}
      {plan.skippedSmall.length > 0 ? (
        <p className="mt-1.5 text-[11px] font-medium text-muted">
          Nominal di bawah Rp1.000 (dilewati): {plan.skippedSmall.map((c) => c.name).join(", ")}.
        </p>
      ) : null}
    </>
  );
}

/**
 * Pratinjau template 50/30/20 sebelum diterapkan: rencana dihitung di server
 * (hasil `buildBucketBudgetTemplate`) lalu ditampilkan di sini, sehingga
 * pengguna melihat batas tiap kategori + total sebelum menekan Terapkan.
 */
export function BucketTemplatePreview({
  monthISO,
  plan,
  totalAmount,
  hasTotal,
  ratios,
  disabledHint,
  initialOpen = false,
}: {
  monthISO: string;
  plan: TemplatePlan;
  /** Budget total yang akan dibuat (0 = tidak ada / sudah ada budget total). */
  totalAmount: number;
  hasTotal: boolean;
  ratios: BucketRatios;
  disabledHint: string | null;
  initialOpen?: boolean;
}) {
  const [open, setOpen] = useState(initialOpen);
  const [state, action, pending] = useActionState(applyBucketBudgetTemplate, undefined);
  const nothingToCreate = plan.entries.length === 0 && totalAmount <= 0;

  return (
    <div className="mt-4 rounded-xl border-2 border-border bg-surface-2/60 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-fg">Pakai porsi ini untuk budget kategori</p>
          <p className="mt-1 text-[11px] font-medium text-muted">
            Buat batas tiap kategori pengeluaran aktif sesuai kelompoknya (dibagi rata per
            kelompok), plus budget total = pemasukan − tabungan. Budget yang sudah ada tidak
            ditimpa.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          leading={<Eye aria-hidden className="size-3.5" />}
          className="min-h-9 shrink-0 px-2.5 text-xs"
        >
          {open ? "Tutup" : "Lihat pratinjau"}
        </Button>
      </div>

      {open ? (
        <div className="hb-enter mt-3 rounded-xl border-2 border-border bg-surface p-3.5">
          <p className="text-xs font-bold text-fg">Pratinjau budget yang akan dibuat</p>
          <div className="mt-2">
            <BucketTemplateBreakdown
              plan={plan}
              totalAmount={totalAmount}
              hasTotal={hasTotal}
              ratios={ratios}
            />
          </div>
        </div>
      ) : null}

      <form action={action} className="mt-2.5">
        <input type="hidden" name="month" value={monthISO} />
        <Button
          type="submit"
          loading={pending}
          disabled={disabledHint !== null || nothingToCreate}
          leading={<Sparkles aria-hidden className="size-4" />}
          className="min-h-11 w-full text-sm"
        >
          Terapkan template 50/30/20
        </Button>
      </form>
      {disabledHint ? <p className="mt-2 text-[11px] font-medium text-muted">{disabledHint}</p> : null}
      <StateMessage state={state} />
    </div>
  );
}
