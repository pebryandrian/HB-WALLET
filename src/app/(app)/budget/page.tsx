import { Suspense } from "react";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { BudgetManager } from "@/components/budget/budget-manager";
import { SharedBudgets } from "@/components/budget/shared-budgets";
import { getCurrentUser } from "@/lib/auth/session";
import { getBudgetPageData } from "@/lib/data/budgets";
import { getSharedBudgets } from "@/lib/data/budget-sharing";
import { addMonths, fiscalPeriodOf, parseISODate, periodLabel, startOfMonth, toISODate, todayOf } from "@/lib/finance/period";
import { isValidMonthStart } from "@/lib/validation";

export const metadata = { title: "Budget" };

export default function BudgetPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  return (
    <div>
      <PageHeader title="Budget" subtitle="Batas pengeluaran dan sisa yang aman." />
      <Suspense fallback={<BudgetSkeleton />}>
        <BudgetContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function BudgetContent({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams;
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  const monthISO = isValidMonthStart(month) ? month : undefined;
  const [data, sharedBudgets] = await Promise.all([
    getBudgetPageData(supabase, user.id, monthISO),
    getSharedBudgets(supabase, monthISO),
  ]);

  const { data: profile } = await supabase
    .from("profiles")
    .select("month_start_day")
    .eq("id", user.id)
    .maybeSingle();
  const monthStartDay = profile?.month_start_day ?? 1;

  // The current label month for this user: the period containing today.
  const currentLabelISO = toISODate(fiscalPeriodOf(todayOf(), monthStartDay).monthStart);
  const selectedMonthStart = startOfMonth(parseISODate(data.monthISO));
  const prevMonthISO = toISODate(addMonths(selectedMonthStart, -1));
  const nextMonthISO =
    data.monthISO < currentLabelISO ? toISODate(addMonths(selectedMonthStart, 1)) : null;

  return (
    <>
      <BudgetManager
        data={data}
        monthLabel={periodLabel(selectedMonthStart)}
        prevMonthISO={prevMonthISO}
        nextMonthISO={nextMonthISO}
      />
      <SharedBudgets views={sharedBudgets} />
    </>
  );
}

function BudgetSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-10 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-28 animate-pulse rounded-card bg-surface" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
