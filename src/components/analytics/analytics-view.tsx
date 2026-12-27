"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import { ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { cn } from "@/lib/cn";
import { formatRupiah } from "@/lib/finance/format";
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
import { DURATION, EASE_OUT } from "@/lib/motion";
import { renderIcon } from "@/lib/icons";
import type { AnalyticsPageData } from "@/lib/data/analytics";
import { SlidingTabs, type SlidingTabOption } from "@/components/ui/sliding-tabs";

const PERIOD_HREF = (period: StatsPeriod, anchorISO: string) =>
  `/laporan?period=${period}&anchor=${anchorISO}`;

const PERIOD_OPTIONS: readonly SlidingTabOption<StatsPeriod>[] = STATS_PERIODS.map((p) => ({
  value: p,
  label: STATS_PERIOD_LABEL[p],
}));

const BAR_COLORS = ["bg-block-pink", "bg-block-blue", "bg-block-green", "bg-accent", "bg-block-orange"];

const SWAP_DISTANCE = 20;
const LABEL_SWAP_DISTANCE = 12;

/** Whole-content swap: slides with the navigation direction, then settles. */
const contentVariants: Variants = {
  enter: (direction: ViewDirection) => ({
    opacity: 0,
    x: direction === 0 ? 0 : direction * SWAP_DISTANCE,
  }),
  center: {
    opacity: 1,
    x: 0,
    transition: {
      duration: DURATION.base,
      ease: EASE_OUT,
      staggerChildren: 0.035,
      delayChildren: 0.04,
    },
  },
  // Only the wrapper moves/fades on exit: sections stay put so the swap
  // finishes in the wrapper's duration instead of waiting on every card.
  exit: (direction: ViewDirection) => ({
    opacity: 0,
    x: direction === 0 ? 0 : direction * -SWAP_DISTANCE,
    transition: { duration: 0.16, ease: EASE_OUT },
  }),
};

/** Sections and cards revealed in sequence by the content wrapper's variants. */
const blockVariants: Variants = {
  enter: { opacity: 0, y: 12 },
  center: {
    opacity: 1,
    y: 0,
    transition: {
      duration: DURATION.base,
      ease: EASE_OUT,
      staggerChildren: 0.03,
      delayChildren: 0.02,
    },
  },
};

const cardVariants: Variants = {
  enter: { opacity: 0, y: 12 },
  center: { opacity: 1, y: 0, transition: { duration: 0.26, ease: EASE_OUT } },
};

const labelVariants: Variants = {
  enter: (direction: ViewDirection) => ({
    opacity: 0,
    x: direction === 0 ? 0 : direction * LABEL_SWAP_DISTANCE,
  }),
  center: { opacity: 1, x: 0, transition: { duration: 0.22, ease: EASE_OUT } },
  exit: (direction: ViewDirection) => ({
    opacity: 0,
    x: direction === 0 ? 0 : direction * -LABEL_SWAP_DISTANCE,
    transition: { duration: 0.12, ease: EASE_OUT },
  }),
};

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

  return (
    <div className="space-y-5">
      {/* Period controls */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: DURATION.base, ease: EASE_OUT }}
        className="space-y-4"
      >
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
            <AnimatePresence initial={false} custom={labelState.direction}>
              <motion.p
                key={labelState.key}
                custom={labelState.direction}
                variants={labelVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className="col-start-1 row-start-1 text-center font-display text-lg font-bold whitespace-nowrap text-fg sm:text-xl"
              >
                {labelWindow.label}
              </motion.p>
            </AnimatePresence>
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
      </motion.div>

      {/* Period content: dimmed while the next window loads, then swapped directionally */}
      <div
        aria-busy={pending !== null || undefined}
        className={cn(
          "-mx-4 overflow-x-clip px-4 transition-opacity duration-200 lg:-mx-6 lg:px-6",
          pending !== null && "opacity-60",
        )}
      >
        <AnimatePresence mode="wait" custom={contentState.direction}>
          <motion.div
            key={contentState.key}
            custom={contentState.direction}
            variants={contentVariants}
            initial="enter"
            animate="center"
            exit="exit"
            className="space-y-5"
          >
            {/* Summary strip */}
            <motion.section variants={blockVariants} className="grid grid-cols-2 gap-3.5">
              {[
                { label: "Pemasukan", value: formatRupiah(summary.income), block: "bg-block-green", className: "text-ink" },
                { label: "Pengeluaran", value: formatRupiah(summary.expense), block: "bg-block-pink", className: "text-ink" },
                {
                  label: "Selisih",
                  value: `${summary.net > 0 ? "+" : summary.net < 0 ? "−" : ""}${formatRupiah(Math.abs(summary.net))}`,
                  block: "bg-block-blue",
                  className: summary.net < 0 ? "text-block-danger" : "text-ink",
                },
                { label: "Rata-rata transaksi", value: formatRupiah(summary.average), block: "bg-accent", className: "text-ink" },
              ].map((item) => (
                <motion.div
                  key={item.label}
                  variants={cardVariants}
                  className={cn("rounded-card border-2 border-ink p-5 shadow-ink", item.block)}
                >
                  <p className="text-xs font-bold tracking-wide text-ink/70 uppercase">{item.label}</p>
                  <p className={cn("tabular mt-2 font-display text-lg font-bold", item.className)}>{item.value}</p>
                </motion.div>
              ))}
            </motion.section>

            {/* Income vs expense chart */}
            <motion.section
              variants={blockVariants}
              className="rounded-card border-2 border-border bg-surface p-5 shadow-nb"
            >
              <h2 className="font-display text-base font-bold text-fg">Pemasukan vs pengeluaran</h2>
              {hasData ? (
                <div className="mt-4 h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.25} vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 10, fill: "var(--muted)" }}
                        interval="preserveStartEnd"
                        tickLine={false}
                        axisLine={{ stroke: "var(--border)" }}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: "var(--muted)" }}
                        tickFormatter={(v: number) => (v >= 1_000_000 ? `${v / 1_000_000}jt` : v >= 1000 ? `${v / 1000}rb` : String(v))}
                        tickLine={false}
                        axisLine={false}
                        width={44}
                      />
                      <Tooltip
                        formatter={(value) => formatRupiah(Number(value))}
                        labelStyle={{ color: "var(--fg)", fontWeight: 700 }}
                        itemStyle={{ color: "var(--fg)" }}
                        contentStyle={{
                          background: "var(--surface)",
                          color: "var(--fg)",
                          border: "2px solid var(--border)",
                          borderRadius: 12,
                          boxShadow: "4px 4px 0 0 var(--nb-shadow)",
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11, fontWeight: 600 }} />
                      <Bar dataKey="income" name="Pemasukan" fill="var(--color-block-green)" stroke="var(--color-ink)" strokeWidth={1.5} radius={[4, 4, 0, 0]} animationDuration={650} />
                      <Bar dataKey="expense" name="Pengeluaran" fill="var(--color-block-pink)" stroke="var(--color-ink)" strokeWidth={1.5} radius={[4, 4, 0, 0]} animationDuration={650} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="mt-4 text-sm font-medium text-muted">Belum ada data untuk ditampilkan di periode ini.</p>
              )}
            </motion.section>

            {/* Monthly comparison */}
            <motion.section
              variants={blockVariants}
              className="rounded-card border-2 border-border bg-surface p-5 shadow-nb"
            >
              <h2 className="font-display text-base font-bold text-fg">Dibanding periode sebelumnya</h2>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="font-medium text-muted">Pemasukan</dt>
                  <dd className="text-right">
                    <span className="tabular font-semibold text-fg">{formatRupiah(previousSummary.income)}</span>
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
                    <span className="tabular font-semibold text-fg">{formatRupiah(previousSummary.expense)}</span>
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
            </motion.section>

            {/* Expense breakdown */}
            <motion.section
              variants={blockVariants}
              className="rounded-card border-2 border-border bg-surface p-5 shadow-nb"
            >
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
                          <span className="block font-bold text-fg">{formatRupiah(item.amount)}</span>
                          {item.percent}%
                        </span>
                      </div>
                      <div className="mt-2 h-3 w-full overflow-hidden rounded-full border-2 border-border bg-surface-2">
                        <motion.div
                          className={cn("h-full rounded-full", BAR_COLORS[idx % BAR_COLORS.length])}
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.min(100, item.percent)}%` }}
                          transition={{ duration: 0.7, ease: EASE_OUT, delay: 0.15 + idx * 0.06 }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </motion.section>

            {/* Transaction stats */}
            <motion.section
              variants={blockVariants}
              className="rounded-card border-2 border-border bg-surface p-5 shadow-nb"
            >
              <h2 className="font-display text-base font-bold text-fg">Statistik transaksi</h2>
              <p className="mt-3 text-sm font-medium text-muted">
                {summary.count} transaksi · rata-rata {formatRupiah(summary.average)} · terbesar{" "}
                {formatRupiah(summary.largest)}
              </p>
            </motion.section>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
