import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Landmark, Layers, Plus, Wallet } from "lucide-react";

import { ProgressBar } from "@/components/ui/progress";
import { Money } from "@/components/privacy/privacy-provider";
import { TransactionRow } from "@/components/transaction/transaction-row";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/reveal";
import { DashboardSkeleton } from "@/components/layout/page-skeleton";
import { DashboardHeader } from "./dashboard-header";
import { getCurrentUser, getViewerProfile } from "@/lib/auth/session";
import { getDashboardSummary } from "@/lib/data/dashboard";
import { cn } from "@/lib/cn";
import { renderIcon } from "@/lib/icons";
import {
  addMonths,
  fiscalPeriodOf,
  parseISODate,
  startOfMonth,
  toISODate,
  todayOf,
} from "@/lib/finance/period";
import { isValidMonthStart } from "@/lib/validation";
import { redirect } from "next/navigation";

export const metadata = { title: "Beranda" };

/** Rotating block colors for the breakdown bars. */
const BAR_COLORS = ["bg-block-pink", "bg-block-blue", "bg-block-green", "bg-accent", "bg-block-orange"];

export default function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  return (
    <div className="py-6">
      {/*
        Header dirender statis (bagian App Shell): judul langsung terlihat dari
        HTML server / prefetch tanpa menunggu data. Hanya sapaan nama dan
        inisial avatar yang di-stream lewat Suspense kecil (profil di-dedupe
        dengan AppChrome lewat React.cache).
      */}
      <DashboardHeader />
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function DashboardContent({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const { month } = await searchParams;
  const monthISO = isValidMonthStart(month) ? month : undefined;

  const [{ supabase, user }, profile] = await Promise.all([getCurrentUser(), getViewerProfile()]);
  if (!user) redirect("/masuk");

  // Profil sudah diambil bersama AppChrome (dedupe React.cache); tidak perlu
  // query profil kedua di loader.
  const s = await getDashboardSummary(supabase, user.id, monthISO, profile);

  const budgetRatio =
    s.budgetTotal && s.budgetTotal > 0 ? Math.min(999, (s.spentThisPeriod / s.budgetTotal) * 100) : 0;
  const budgetStatus = budgetRatio >= 100 ? "lewat" : budgetRatio >= 80 ? "waspada" : "aman";

  // Month navigation helpers. `monthStartDay` sudah diambil di
  // getDashboardSummary — tidak perlu round-trip profil kedua.
  const monthStartDay = s.monthStartDay;
  const selectedStart = startOfMonth(parseISODate(s.monthISO));
  const prevMonthISO = toISODate(addMonths(selectedStart, -1));
  const currentLabelISO = toISODate(fiscalPeriodOf(todayOf(), monthStartDay).monthStart);
  const nextMonthISO = s.monthISO < currentLabelISO ? toISODate(addMonths(selectedStart, 1)) : null;
  const isCurrentMonth = s.monthISO === currentLabelISO;

  const topExpense = s.expenseBreakdown.slice(0, 5);
  // Selisih arus kas periode terpilih: pemasukan − pengeluaran.
  const netThisPeriod = s.incomeThisPeriod - s.spentThisPeriod;

  return (
    <>
      {/* Balance hero — blok kuning utama */}
      <Reveal>
        <section className="hero-gradient relative overflow-hidden rounded-card border-2 border-ink p-6 text-ink shadow-ink-lg">
          <p className="text-xs font-bold tracking-wide text-ink/70 uppercase">Saldo tersedia</p>
          <p
            className={cn(
              "tabular mt-2 font-display text-4xl font-bold",
              s.totalBalance < 0 ? "text-block-danger" : "text-ink",
            )}
          >
            <Money amount={s.totalBalance} />
          </p>
          <p className="mt-3 max-w-[34ch] text-sm font-medium text-ink/80">
            {s.hasBudget ? (
              isCurrentMonth ? (
                s.remaining < 0 ? (
                  <>
                    Budget {s.periodLabelText} sudah lewat <Money amount={-s.remaining} />.
                  </>
                ) : (
                  <>
                    Sisa <Money amount={s.remaining} /> sampai {s.periodRangeText}.
                  </>
                )
              ) : (
                <>
                  Sisa budget {s.periodLabelText}: <Money amount={s.remaining} />.
                </>
              )
            ) : (
              "Atur budget periode ini supaya HB Wallet bisa hitung jatah harianmu."
            )}
          </p>
          {!s.hasBudget ? (
            <Link
              href="/budget"
              className="mt-5 inline-flex min-h-11 items-center gap-1.5 rounded-xl border-2 border-ink bg-paper px-4 text-sm font-bold text-ink shadow-ink-sm transition active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
            >
              Atur budget <ArrowRight aria-hidden className="size-4" />
            </Link>
          ) : null}
        </section>
      </Reveal>

      {/* Month selector */}
      <Reveal>
        <div className="mt-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link
              href={`/dashboard?month=${prevMonthISO}`}
              aria-label="Bulan sebelumnya"
              className="grid size-9 place-items-center rounded-lg border-2 border-border bg-surface text-base font-bold text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
            >
              ‹
            </Link>
            <span
              className="inline-flex min-h-9 items-center rounded-full border-2 border-border bg-surface px-3 text-xs font-bold text-fg shadow-nb-xs"
              aria-live="polite"
            >
              {s.monthLabel}
            </span>
            {nextMonthISO ? (
              <Link
                href={`/dashboard?month=${nextMonthISO}`}
                aria-label="Bulan berikutnya"
                className="grid size-9 place-items-center rounded-lg border-2 border-border bg-surface text-base font-bold text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
              >
                ›
              </Link>
            ) : null}
          </div>
          <span className="text-[11px] font-medium text-muted">{s.periodRangeText}</span>
        </div>
      </Reveal>

      {/* Income & expense for the selected month */}
      <Stagger className="mt-4 grid grid-cols-2 gap-3.5">
        <StaggerItem className="rounded-card border-2 border-ink bg-block-green p-5 text-ink shadow-ink">
          <p className="text-xs font-bold tracking-wide text-ink/70 uppercase">Pemasukan</p>
          <p className="tabular mt-2 font-display text-lg font-bold text-ink">
            <Money amount={s.incomeThisPeriod} />
          </p>
        </StaggerItem>
        <StaggerItem className="rounded-card border-2 border-ink bg-block-pink p-5 text-ink shadow-ink">
          <p className="text-xs font-bold tracking-wide text-ink/70 uppercase">Pengeluaran</p>
          <p className="tabular mt-2 font-display text-lg font-bold text-ink">
            <Money amount={s.spentThisPeriod} />
          </p>
        </StaggerItem>
        <StaggerItem className="col-span-2 rounded-card border-2 border-ink bg-block-blue p-5 text-ink shadow-ink">
          <p className="text-xs font-bold tracking-wide text-ink/70 uppercase">
            Selisih pemasukan − pengeluaran
          </p>
          <p
            className={cn(
              "tabular mt-2 font-display text-lg font-bold",
              netThisPeriod < 0 ? "text-block-danger" : "text-ink",
            )}
          >
            <Money amount={netThisPeriod} signed={netThisPeriod > 0 ? "income" : "neutral"} />
          </p>
          <p className="mt-1 text-[11px] font-semibold text-ink/70">
            {netThisPeriod > 0
              ? "Pemasukan lebih besar dari pengeluaran."
              : netThisPeriod < 0
                ? "Pengeluaran lebih besar dari pemasukan."
                : "Pemasukan dan pengeluaran sama besar."}
          </p>
        </StaggerItem>
      </Stagger>

      {/* Quick actions */}
      <Stagger className="mt-4 grid grid-cols-2 gap-3.5">
        <StaggerItem>
          <Link
            href="/transaksi/baru?type=expense"
            className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-ink bg-accent px-4 text-sm font-bold text-ink shadow-ink-sm transition active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
          >
            <Plus aria-hidden className="size-4 stroke-[2.7]" /> Pengeluaran
          </Link>
        </StaggerItem>
        <StaggerItem>
          <Link
            href="/transaksi/baru?type=income"
            className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-border bg-surface px-4 text-sm font-bold text-fg shadow-nb-sm transition active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
          >
            <Plus aria-hidden className="size-4 stroke-[2.7]" /> Pemasukan
          </Link>
        </StaggerItem>
      </Stagger>

      {/* Total budget card */}
      <Reveal>
        <Link
          href="/budget"
          className="mt-4 block rounded-card border-2 border-border bg-surface p-5 shadow-nb transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-nb-xs"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
              <Layers aria-hidden className="size-3.5" /> Budget {s.monthLabel}
            </span>
            {s.budgetTotal ? (
              <span
                className={cn(
                  "rounded-full border-2 border-ink px-2 py-0.5 text-[11px] font-bold text-ink",
                  budgetStatus === "lewat"
                    ? "bg-block-red"
                    : budgetStatus === "waspada"
                      ? "bg-block-orange"
                      : "bg-block-green",
                )}
              >
                {Math.min(999, Math.round(budgetRatio))}%
              </span>
            ) : null}
          </div>
          <p className="tabular mt-2 font-display text-xl font-bold text-fg">
            {s.budgetTotal ? <Money amount={s.budgetTotal - s.spentThisPeriod} /> : "Belum diatur"}
          </p>
          {s.budgetTotal ? (
            <>
              <ProgressBar value={budgetRatio} status={budgetStatus} className="mt-3" label="Pemakaian budget" />
              <p className="mt-2 text-[11px] font-medium text-muted">
                <Money amount={s.spentThisPeriod} /> dari <Money amount={s.budgetTotal} />
              </p>
            </>
          ) : (
            <span className="mt-1.5 block text-[11px] font-medium text-muted">Tap untuk atur</span>
          )}
        </Link>
      </Reveal>

      {/* Net worth card */}
      <Reveal>
        <Link
          href="/aset"
          className="mt-4 block rounded-card border-2 border-border bg-surface p-5 shadow-nb transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-nb-xs"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
              <Landmark aria-hidden className="size-3.5" /> Kekayaan bersih
            </span>
            <ArrowRight aria-hidden className="size-4 shrink-0 text-muted" />
          </div>
          <p
            className={cn(
              "tabular mt-2 font-display text-xl font-bold",
              s.netWorth.netWorth < 0 ? "text-negative" : "text-fg",
            )}
          >
            <Money amount={s.netWorth.netWorth} />
          </p>
          <p className="mt-1.5 text-[11px] font-medium text-muted">
            Dompet <Money amount={s.netWorth.walletTotal} /> · Aset{" "}
            <Money amount={s.netWorth.assetsTotal} /> · Piutang{" "}
            <Money amount={s.netWorth.receivableOpen} /> · Utang <Money amount={s.netWorth.debtOpen} />
          </p>
          {s.assetCount === 0 ? (
            <span className="mt-1.5 block text-[11px] font-medium text-muted">
              Catat aset seperti rumah, kendaraan, emas, atau investasi supaya angkanya utuh.
            </span>
          ) : null}
        </Link>
      </Reveal>

      {/* Recent transactions */}
      <section className="mt-6">
        <Reveal>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-bold tracking-wide text-muted uppercase">Transaksi terakhir</h2>
            <Link href="/transaksi" className="text-xs font-bold text-fg underline decoration-2 underline-offset-2">
              Lihat semua
            </Link>
          </div>
        </Reveal>
        {s.recentTransactions.length > 0 ? (
          <Stagger
            as="ul"
            className="divide-y-2 divide-border overflow-hidden rounded-card border-2 border-border bg-surface shadow-nb"
          >
            {s.recentTransactions.map((t) => (
              <StaggerItem key={t.id} as="li">
                <TransactionRow transaction={t} />
              </StaggerItem>
            ))}
          </Stagger>
        ) : (
          <Reveal>
            <div className="rounded-card border-2 border-dashed border-border bg-surface p-5 text-center shadow-nb-sm">
              <p className="text-sm font-bold text-fg">Belum ada transaksi bulan ini</p>
              <p className="mt-1.5 text-xs text-muted">Mulai catat pengeluaran atau pemasukan pertamamu.</p>
            </div>
          </Reveal>
        )}
      </section>

      {/* Expense breakdown */}
      {topExpense.length > 0 ? (
        <section className="mt-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb">
          <h2 className="font-display text-base font-bold text-fg">Ke mana uangmu pergi</h2>
          <ul className="mt-4 space-y-4">
            {topExpense.map((item, idx) => (
              <li key={`${item.categoryId ?? "none"}-${item.name}`}>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg border-2 border-border bg-surface-2 text-fg">
                      {renderIcon(item.icon, "size-4")}
                    </span>
                    <span className="truncate font-semibold text-fg">{item.name}</span>
                  </span>
                  <span className="tabular shrink-0 text-right text-xs text-muted">
                    <span className="block font-bold text-fg"><Money amount={item.amount} /></span>
                    {item.percent}%
                  </span>
                </div>
                <div className="mt-2 h-3 w-full overflow-hidden rounded-full border-2 border-border bg-surface-2">
                  <div
                    className={cn("h-full rounded-full", BAR_COLORS[idx % BAR_COLORS.length])}
                    style={{ width: `${Math.min(100, item.percent)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Manage links */}
      <section className="mt-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb">
        <p className="text-xs font-bold tracking-wide text-muted uppercase">Kelola</p>
        <div className="mt-2.5 flex flex-col gap-1.5">
          <Link
            href="/dompet"
            className="flex min-h-11 items-center justify-between rounded-xl px-2 text-sm font-semibold text-fg transition hover:bg-surface-2"
          >
            <span className="flex items-center gap-2">
              <Wallet aria-hidden className="size-4" /> Dompet &amp; saldo ({s.walletCount})
            </span>
            <ArrowRight aria-hidden className="size-4" />
          </Link>
          <Link
            href="/kategori"
            className="flex min-h-11 items-center justify-between rounded-xl px-2 text-sm font-semibold text-fg transition hover:bg-surface-2"
          >
            <span className="flex items-center gap-2">
              <Layers aria-hidden className="size-4" /> Kategori ({s.categoryCount})
            </span>
            <ArrowRight aria-hidden className="size-4" />
          </Link>
          <Link
            href="/aset"
            className="flex min-h-11 items-center justify-between rounded-xl px-2 text-sm font-semibold text-fg transition hover:bg-surface-2"
          >
            <span className="flex items-center gap-2">
              <Landmark aria-hidden className="size-4" /> Aset &amp; kekayaan bersih ({s.assetCount})
            </span>
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
      </section>
    </>
  );
}

