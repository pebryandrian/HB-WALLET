"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, LoaderCircle, Printer } from "lucide-react";
import { Money } from "@/components/privacy/privacy-provider";
import { cn } from "@/lib/cn";
import { fiscalPeriodOf, parseISODate, toISODate } from "@/lib/finance/period";
import {
  STATS_PERIODS,
  STATS_PERIOD_LABEL,
  formatShortDateID,
  statsWindow,
  type StatsPeriod,
} from "@/lib/finance/range";
import {
  reconcilePendingView,
  shiftStatsView,
  statsViewDirection,
  type StatsView,
  type ViewDirection,
} from "@/lib/finance/stats-view";
import { renderIcon } from "@/lib/icons";
import type { AnalyticsPageData } from "@/lib/data/analytics";
import { SlidingTabs, type SlidingTabOption } from "@/components/ui/sliding-tabs";

const PERIOD_HREF = (period: StatsPeriod, anchorISO: string) =>
  `/laporan?period=${period}&anchor=${anchorISO}`;

const PERIOD_OPTIONS: readonly SlidingTabOption<StatsPeriod>[] = STATS_PERIODS.map((p) => ({
  value: p,
  label: STATS_PERIOD_LABEL[p],
}));

/**
 * Grafik Recharts (~400 KB) dimuat dinamis: tidak ikut bundle awal halaman
 * Statistik dan hanya diunduh saat bagian grafik dirender.
 */
const IncomeExpenseChart = dynamic(
  () => import("@/components/analytics/income-expense-chart").then((m) => m.IncomeExpenseChart),
  {
    ssr: false,
    loading: () => (
      <div className="mt-4 h-56 w-full animate-pulse rounded-card bg-surface-2" aria-hidden />
    ),
  },
);

const BAR_COLORS = ["bg-block-pink", "bg-block-blue", "bg-block-green", "bg-accent", "bg-block-orange"];

export function AnalyticsView({
  data,
  period,
  anchorISO,
}: {
  data: AnalyticsPageData;
  period: StatsPeriod;
  anchorISO: string;
}) {
  const router = useRouter();
  const { summary, previousSummary, comparison, series, expenseBreakdown, window, monthStartDay } =
    data;

  const serverView: StatsView = { period, anchorISO };

  // Nav state:
  // - `base` = window the server last rendered.
  // - `pending` = newest window the user asked for (optimistic).
  // - `shown` = what the label and controls display (`pending ?? base`).
  // - `data` = the server payload last seen; a new reference for the same
  //   window means the server re-rendered that URL (e.g. browser Back while a
  //   click was still in flight), so any unconfirmed pending view is dropped.
  // Reconciles in render whenever server props arrive so Back/Forward and
  // stale responses always snap back to what the server really rendered.
  const [nav, setNav] = useState<{
    base: StatsView;
    pending: StatsView | null;
    arrowStep: -1 | 1 | 0;
    data: AnalyticsPageData;
  }>({ base: serverView, pending: null, arrowStep: 0, data });

  let current = nav;
  if (current.base.period !== period || current.base.anchorISO !== anchorISO) {
    const nextPending = reconcilePendingView(current.base, current.pending, serverView, monthStartDay);
    current = {
      base: serverView,
      pending: nextPending,
      arrowStep: nextPending ? current.arrowStep : 0,
      data,
    };
    setNav(current);
  } else if (current.data !== data) {
    current = { base: current.base, pending: null, arrowStep: 0, data };
    setNav(current);
  }
  const pending = current.pending;
  const shown: StatsView = pending ?? current.base;

  // Direction of the label swap: measured from the previously displayed
  // window to the new one, so next/prev, tab changes and Back all move the
  // right way — even before new data arrives.
  const labelWindow = statsWindow(shown.period, shown.anchorISO, monthStartDay);
  const labelKey = `${labelWindow.period}:${labelWindow.from.getTime()}`;
  const [labelState, setLabelState] = useState<{
    key: string;
    view: StatsView;
    direction: ViewDirection;
  }>({ key: labelKey, view: shown, direction: 0 });
  if (labelState.key !== labelKey) {
    setLabelState({
      key: labelKey,
      view: shown,
      direction: statsViewDirection(labelState.view, shown, monthStartDay),
    });
  }

  // Content direction: derived from server windows as they render, so the
  // slide always reflects the data that actually arrived.
  const contentFrom = window.from.getTime();
  const contentKey = `${window.period}:${contentFrom}`;
  const [contentState, setContentState] = useState<{
    key: string;
    period: StatsPeriod;
    from: number;
    direction: ViewDirection;
  }>({ key: contentKey, period: window.period, from: contentFrom, direction: 0 });
  if (contentState.key !== contentKey) {
    setContentState({
      key: contentKey,
      period: window.period,
      from: contentFrom,
      direction:
        contentState.period !== window.period
          ? 0
          : contentFrom > contentState.from
            ? 1
            : contentFrom < contentState.from
              ? -1
              : 0,
    });
  }

  function navigate(next: StatsView, arrowStep: -1 | 1 | 0) {
    setNav({ base: current.base, pending: next, arrowStep, data });
    router.push(PERIOD_HREF(next.period, next.anchorISO));
  }

  function changePeriod(nextPeriod: StatsPeriod) {
    // Tabs are not a time step, so the label crossfades without sliding.
    if (nextPeriod === shown.period) return;
    navigate({ period: nextPeriod, anchorISO: shown.anchorISO }, 0);
  }

  function shiftWindow(step: -1 | 1) {
    navigate(shiftStatsView(shown, step, monthStartDay), step);
  }

  const chartData = series.map((b) => ({
    label: formatShortDateID(b.dateISO),
    income: b.income,
    expense: b.expense,
  }));

  const hasData = summary.count > 0;
  const loadingPrev = pending !== null && current.arrowStep === -1;
  const loadingNext = pending !== null && current.arrowStep === 1;
  const printMonthISO = toISODate(fiscalPeriodOf(parseISODate(shown.anchorISO), monthStartDay).monthStart);

  return (
    <div className="space-y-5">
      {/* Period controls */}
      <div className="hb-enter space-y-4">
        <SlidingTabs
          label="Periode statistik"
          options={PERIOD_OPTIONS}
          value={shown.period}
          onChange={changePeriod}
        />

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            aria-label="Periode sebelumnya"
            aria-busy={loadingPrev || undefined}
            onClick={() => shiftWindow(-1)}
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
              loadingPrev ? "cursor-progress" : "cursor-pointer",
            )}
          >
            {loadingPrev ? (
              <LoaderCircle aria-hidden className="size-5 animate-spin stroke-[2.5]" />
            ) : (
              <ChevronLeft aria-hidden className="size-5 stroke-[2.5]" />
            )}
          </button>

          <p className="sr-only" aria-live="polite" aria-atomic="true">
            {labelWindow.label}
          </p>
          <div aria-hidden className="grid h-8 min-w-0 flex-1 place-items-center overflow-hidden">
            <p
              key={labelState.key}
              className={cn(
                "col-start-1 row-start-1 text-center font-display text-lg font-bold whitespace-nowrap text-fg sm:text-xl",
                labelState.direction === 1
                  ? "hb-slide-next"
                  : labelState.direction === -1
                    ? "hb-slide-prev"
                    : "hb-enter",
              )}
            >
              {labelWindow.label}
            </p>
          </div>

          <button
            type="button"
            aria-label="Periode berikutnya"
            aria-busy={loadingNext || undefined}
            onClick={() => shiftWindow(1)}
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
              loadingNext ? "cursor-progress" : "cursor-pointer",
            )}
          >
            {loadingNext ? (
              <LoaderCircle aria-hidden className="size-5 animate-spin stroke-[2.5]" />
            ) : (
              <ChevronRight aria-hidden className="size-5 stroke-[2.5]" />
            )}
          </button>
        </div>

        <div className="flex justify-end">
          <Link
            href={`/laporan/cetak?month=${printMonthISO}`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border-2 border-border bg-surface px-3 text-xs font-bold text-fg shadow-nb-xs transition hover:bg-surface-2 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          >
            <Printer aria-hidden className="size-4" /> Cetak laporan bulanan
          </Link>
        </div>
      </div>

      {/* Period content: dimmed while the next window loads, then swapped directionally */}
      <div
        aria-busy={pending !== null || undefined}
        className={cn(
          "-mx-4 overflow-x-clip px-4 transition-opacity duration-200 lg:-mx-6 lg:px-6",
          pending !== null && "opacity-60",
        )}
      >
        {/*
          CSS-only swap keyed by data window: visible from server HTML (no
          hydration wait), and slides in the navigation direction once the
          server commits the next window.
        */}
        <div
          key={contentState.key}
          className={cn(
            "space-y-5",
            contentState.direction === 1
              ? "hb-slide-next"
              : contentState.direction === -1
                ? "hb-slide-prev"
                : "hb-enter",
          )}
        >
          <div className="hb-stagger space-y-5">
            {/* Summary strip */}
            <section className="grid grid-cols-2 gap-3.5">
              {[
                { label: "Pemasukan", node: <Money amount={summary.income} />, block: "bg-block-green", className: "text-ink" },
                { label: "Pengeluaran", node: <Money amount={summary.expense} />, block: "bg-block-pink", className: "text-ink" },
                {
                  label: "Selisih",
                  node: (
                    <Money
                      amount={summary.net}
                      signed={summary.net > 0 ? "income" : "neutral"}
                    />
                  ),
                  block: "bg-block-blue",
                  className: summary.net < 0 ? "text-block-danger" : "text-ink",
                },
                { label: "Rata-rata transaksi", node: <Money amount={summary.average} />, block: "bg-accent", className: "text-ink" },
              ].map((item) => (
                <div
                  key={item.label}
                  className={cn("rounded-card border-2 border-ink p-5 shadow-ink", item.block)}
                >
                  <p className="text-xs font-bold tracking-wide text-ink/70 uppercase">{item.label}</p>
                  <p className={cn("tabular mt-2 font-display text-lg font-bold", item.className)}>{item.node}</p>
                </div>
              ))}
            </section>

            {/* Income vs expense chart */}
            <section className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
              <h2 className="font-display text-base font-bold text-fg">Pemasukan vs pengeluaran</h2>
              {hasData ? (
                <IncomeExpenseChart data={chartData} />
              ) : (
                <p className="mt-4 text-sm font-medium text-muted">Belum ada data untuk ditampilkan di periode ini.</p>
              )}
            </section>

            {/* Monthly comparison */}
            <section className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
              <h2 className="font-display text-base font-bold text-fg">Dibanding periode sebelumnya</h2>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="font-medium text-muted">Pemasukan</dt>
                  <dd className="text-right">
                    <span className="tabular font-semibold text-fg"><Money amount={previousSummary.income} /></span>
                    <span
                      className={cn(
                        "ml-2 text-xs font-bold",
                        (comparison.incomeChangePct ?? 0) >= 0 ? "text-positive" : "text-negative",
                      )}
                    >
                      {comparison.incomeChangePct === null
                        ? "—"
                        : `${comparison.incomeChangePct > 0 ? "+" : ""}${comparison.incomeChangePct}%`}
                    </span>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="font-medium text-muted">Pengeluaran</dt>
                  <dd className="text-right">
                    <span className="tabular font-semibold text-fg"><Money amount={previousSummary.expense} /></span>
                    <span
                      className={cn(
                        "ml-2 text-xs font-bold",
                        (comparison.expenseChangePct ?? 0) <= 0 ? "text-positive" : "text-negative",
                      )}
                    >
                      {comparison.expenseChangePct === null
                        ? "—"
                        : `${comparison.expenseChangePct > 0 ? "+" : ""}${comparison.expenseChangePct}%`}
                    </span>
                  </dd>
                </div>
              </dl>
            </section>

            {/* Expense breakdown */}
            <section className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
              <h2 className="font-display text-base font-bold text-fg">Ke mana uangmu pergi</h2>
              {expenseBreakdown.length === 0 ? (
                <p className="mt-4 text-sm font-medium text-muted">Belum ada pengeluaran di periode ini.</p>
              ) : (
                <ul className="mt-4 space-y-4">
                  {expenseBreakdown.slice(0, 5).map((item, idx) => (
                    <li key={`${item.categoryId ?? "none"}-${idx}`}>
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
                          className={cn("hb-bar h-full rounded-full", BAR_COLORS[idx % BAR_COLORS.length])}
                          style={{ width: `${Math.min(100, item.percent)}%`, animationDelay: `${150 + idx * 60}ms` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Transaction stats */}
            <section className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
              <h2 className="font-display text-base font-bold text-fg">Statistik transaksi</h2>
              <p className="mt-3 text-sm font-medium text-muted">
                {summary.count} transaksi · rata-rata <Money amount={summary.average} /> · terbesar{" "}
                <Money amount={summary.largest} />
              </p>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
