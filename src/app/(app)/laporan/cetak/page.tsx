import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Brand } from "@/components/layout/brand";
import { Money } from "@/components/privacy/privacy-provider";
import { PrintButton } from "@/components/reports/print-button";
import { getCurrentUser, getViewerProfile } from "@/lib/auth/session";
import { getAnalyticsPageData } from "@/lib/data/analytics";
import { getBudgetPageData } from "@/lib/data/budgets";
import { getDashboardSummary } from "@/lib/data/dashboard";
import { cn } from "@/lib/cn";
import { addMonths, fiscalPeriodOf, parseISODate, startOfMonth, toISODate, todayOf } from "@/lib/finance/period";
import { formatDateID } from "@/lib/finance/range";
import { isValidMonthStart } from "@/lib/validation";

export const metadata = { title: "Laporan bulanan" };

const BUCKET_STATUS_LABEL: Record<string, string> = {
  aman: "Aman",
  waspada: "Waspada",
  lewat: "Lewat",
};

export default function MonthlyReportPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  return (
    <Suspense fallback={<ReportSkeleton />}>
      <ReportContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ReportContent({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const [{ month }, { supabase, user }, profile] = await Promise.all([
    searchParams,
    getCurrentUser(),
    getViewerProfile(),
  ]);
  if (!user) redirect("/masuk");

  const monthISO = isValidMonthStart(month) ? month : undefined;
  const summary = await getDashboardSummary(supabase, user.id, monthISO, profile);
  const [budget, analytics] = await Promise.all([
    getBudgetPageData(supabase, user.id, summary.monthISO, profile),
    getAnalyticsPageData(supabase, user.id, "monthly", summary.periodRange.from, profile),
  ]);

  const monthStartDay = summary.monthStartDay;
  const currentLabelISO = toISODate(fiscalPeriodOf(todayOf(), monthStartDay).monthStart);
  const selectedStart = startOfMonth(parseISODate(summary.monthISO));
  const prevMonthISO = toISODate(addMonths(selectedStart, -1));
  const nextMonthISO = summary.monthISO < currentLabelISO ? toISODate(addMonths(selectedStart, 1)) : null;
  const net = summary.incomeThisPeriod - summary.spentThisPeriod;

  return (
    <div data-print-report className="space-y-5 py-6">
      {/* Toolbar (tidak ikut tercetak) */}
      <div data-print-hide className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/laporan"
          className="inline-flex min-h-10 items-center gap-1 rounded-xl border-2 border-border bg-surface px-3 text-xs font-bold text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
        >
          <ChevronLeft aria-hidden className="size-4 stroke-[2.5]" /> Kembali
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href={`/laporan/cetak?month=${prevMonthISO}`}
            aria-label="Bulan sebelumnya"
            className="grid size-10 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          >
            <ChevronLeft aria-hidden className="size-4 stroke-[2.5]" />
          </Link>
          <Link
            href={`/laporan/cetak?month=${summary.monthISO}`}
            className="inline-flex min-h-10 items-center rounded-xl border-2 border-border bg-surface px-3 text-xs font-bold text-fg shadow-nb-xs"
          >
            {summary.periodLabelText}
          </Link>
          {nextMonthISO ? (
            <Link
              href={`/laporan/cetak?month=${nextMonthISO}`}
              aria-label="Bulan berikutnya"
              className="grid size-10 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
            >
              <ChevronRight aria-hidden className="size-4 stroke-[2.5]" />
            </Link>
          ) : null}
        </div>
        <PrintButton />
      </div>

      {/* Kepala laporan */}
      <header className="rounded-card border-2 border-ink bg-accent p-5 text-ink shadow-ink">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Brand />
            <h1 className="mt-3 font-display text-2xl leading-tight font-bold">
              Laporan Keuangan Bulanan
            </h1>
            <p className="mt-1 text-sm font-semibold">
              {summary.periodLabelText} · {summary.periodRangeText}
            </p>
          </div>
          <p className="text-xs font-medium text-ink/75">
            Dicetak {formatDateID(toISODate(todayOf()))}
          </p>
        </div>
      </header>

      {/* Ringkasan utama */}
      <section aria-labelledby="report-summary" className="space-y-3">
        <h2 id="report-summary" className="text-xs font-bold tracking-wide text-muted uppercase">
          Ringkasan
        </h2>
        <div className="grid grid-cols-2 gap-3">
          <ReportTile label="Pemasukan" block="bg-block-green">
            <Money amount={summary.incomeThisPeriod} />
          </ReportTile>
          <ReportTile label="Pengeluaran" block="bg-block-pink">
            <Money amount={summary.spentThisPeriod} />
          </ReportTile>
          <ReportTile label="Selisih" block="bg-block-blue">
            <Money amount={net} signed={net > 0 ? "income" : "neutral"} />
          </ReportTile>
          <ReportTile label="Rata-rata transaksi" block="bg-accent">
            <Money amount={analytics.summary.average} />
          </ReportTile>
        </div>
        <div className="rounded-card border-2 border-border bg-surface p-4 shadow-nb">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4">
            <div>
              <dt className="font-medium text-muted">Saldo dompet</dt>
              <dd className="tabular mt-0.5 text-sm font-bold text-fg">
                <Money amount={summary.totalBalance} />
              </dd>
            </div>
            <div>
              <dt className="font-medium text-muted">Kekayaan bersih</dt>
              <dd className="tabular mt-0.5 text-sm font-bold text-fg">
                <Money amount={summary.netWorth.netWorth} />
              </dd>
            </div>
            <div>
              <dt className="font-medium text-muted">Aset</dt>
              <dd className="tabular mt-0.5 text-sm font-bold text-fg">
                <Money amount={summary.netWorth.assetsTotal} />
              </dd>
            </div>
            <div>
              <dt className="font-medium text-muted">Utang − piutang</dt>
              <dd className="tabular mt-0.5 text-sm font-bold text-fg">
                <Money amount={summary.netWorth.debtOpen - summary.netWorth.receivableOpen} />
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-[11px] font-medium text-muted">
            {analytics.summary.count} transaksi · terbesar <Money amount={analytics.summary.largest} /> ·
            dompet <Money amount={summary.netWorth.walletTotal} /> · piutang{" "}
            <Money amount={summary.netWorth.receivableOpen} />
          </p>
        </div>
      </section>

      {/* Budget */}
      <section aria-labelledby="report-budget" className="space-y-3">
        <h2 id="report-budget" className="text-xs font-bold tracking-wide text-muted uppercase">
          Budget {summary.periodLabelText}
        </h2>
        {summary.hasBudget && summary.budgetTotal ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-card border-2 border-border bg-surface p-4 shadow-nb">
              <p className="text-sm font-bold text-fg">
                Total <Money amount={summary.budgetTotal} />
              </p>
              <p className="text-xs font-medium text-muted">
                Terpakai <Money amount={summary.spentThisPeriod} /> · sisa{" "}
                <Money amount={summary.remaining} />
              </p>
            </div>
            {budget.categoryItems.length > 0 ? (
              <ReportTable
                headers={["Kategori", "Batas", "Terpakai", "Sisa"]}
                rows={budget.categoryItems.map((item) => [
                  item.name,
                  <Money key="a" amount={item.amount} />,
                  <Money key="s" amount={item.spent} />,
                  <Money key="r" amount={item.remaining} />,
                ])}
              />
            ) : (
              <p className="text-xs font-medium text-muted">Belum ada budget per kategori.</p>
            )}
          </>
        ) : (
          <p className="rounded-card border-2 border-dashed border-border bg-surface p-4 text-xs font-medium text-muted shadow-nb-sm">
            Belum ada budget untuk periode ini.
          </p>
        )}
      </section>

      {/* Aturan 50/30/20 */}
      {budget.bucketsAvailable ? (
        <section aria-labelledby="report-buckets" className="space-y-3">
          <h2 id="report-buckets" className="text-xs font-bold tracking-wide text-muted uppercase">
            Aturan 50/30/20
          </h2>
          <ReportTable
            headers={["Kelompok", "Target", "Terpakai", "Status"]}
            rows={budget.bucketOverview.items.map((item) => [
              `${item.label} (${item.percent}%)`,
              <Money key="t" amount={item.target} />,
              <Money key="s" amount={item.spent} />,
              BUCKET_STATUS_LABEL[item.status] ?? item.status,
            ])}
          />
        </section>
      ) : null}

      {/* Pengeluaran per kategori */}
      <section aria-labelledby="report-expense" className="space-y-3">
        <h2 id="report-expense" className="text-xs font-bold tracking-wide text-muted uppercase">
          Pengeluaran per kategori
        </h2>
        {analytics.expenseBreakdown.length > 0 ? (
          <ReportTable
            headers={["Kategori", "Jumlah", "Porsi"]}
            rows={analytics.expenseBreakdown.map((item) => [
              item.name,
              <Money key="a" amount={item.amount} />,
              `${item.percent}%`,
            ])}
          />
        ) : (
          <p className="text-xs font-medium text-muted">Belum ada pengeluaran di periode ini.</p>
        )}
      </section>

      {/* Pemasukan per kategori */}
      {analytics.incomeBreakdown.length > 0 ? (
        <section aria-labelledby="report-income" className="space-y-3">
          <h2 id="report-income" className="text-xs font-bold tracking-wide text-muted uppercase">
            Pemasukan per kategori
          </h2>
          <ReportTable
            headers={["Kategori", "Jumlah", "Porsi"]}
            rows={analytics.incomeBreakdown.map((item) => [
              item.name,
              <Money key="a" amount={item.amount} />,
              `${item.percent}%`,
            ])}
          />
        </section>
      ) : null}

      <p className="text-center text-[11px] font-medium text-muted">
        Dibuat dengan HB Wallet · {summary.name}
      </p>
    </div>
  );
}

function ReportTile({
  label,
  block,
  children,
}: {
  label: string;
  block: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("rounded-card border-2 border-ink p-4 text-ink shadow-ink", block)}>
      <p className="text-[10px] font-bold tracking-wide text-ink/70 uppercase">{label}</p>
      <p className="tabular mt-1.5 font-display text-lg font-bold">{children}</p>
    </div>
  );
}

function ReportTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: React.ReactNode[][];
}) {
  return (
    <div className="overflow-x-auto rounded-card border-2 border-border bg-surface shadow-nb">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b-2 border-border bg-surface-2/70">
            {headers.map((header, index) => (
              <th
                key={header}
                scope="col"
                className={cn(
                  "px-3 py-2 font-bold tracking-wide text-muted uppercase",
                  index > 0 && "text-right",
                )}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y-2 divide-border">
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className={cn(
                    "px-3 py-2",
                    cellIndex === 0 ? "font-semibold text-fg" : "tabular text-right font-medium text-fg",
                  )}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportSkeleton() {
  return (
    <div className="space-y-3 py-6" aria-hidden>
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-20 animate-pulse rounded-card bg-surface" />
        <div className="h-20 animate-pulse rounded-card bg-surface" />
      </div>
      <div className="h-40 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
