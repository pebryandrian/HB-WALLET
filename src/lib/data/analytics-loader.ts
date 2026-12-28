import { getCurrentUser, getViewerProfile } from "@/lib/auth/session";
import { getAnalyticsPageData } from "@/lib/data/analytics";
import { STATS_PERIODS, type StatsPeriod } from "@/lib/finance/range";
import { toISODate, todayOf } from "@/lib/finance/period";
import { isRealISODate } from "@/lib/validation";
import { redirect } from "next/navigation";

export function parseStatsPeriod(value?: string): StatsPeriod {
  return (STATS_PERIODS as readonly string[]).includes(value ?? "")
    ? (value as StatsPeriod)
    : "monthly";
}

/**
 * Load the analytics page for the given stats period and anchor date.
 * The default anchor (today) is resolved after `getCurrentUser()` awaits
 * `connection()`, so prerendering never reads `new Date()`.
 */
export async function loadAnalytics(period: StatsPeriod, rawAnchor?: string) {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  const anchorISO =
    rawAnchor && isRealISODate(rawAnchor) ? rawAnchor : toISODate(todayOf());
  // Profil di-dedupe dengan AppChrome (React.cache), jadi panggilan ini tidak
  // menambah round-trip; loader tetap menerima profil yang sudah diambil.
  const profile = await getViewerProfile();
  const data = await getAnalyticsPageData(supabase, user.id, period, anchorISO, profile);
  return { data, anchorISO };
}
