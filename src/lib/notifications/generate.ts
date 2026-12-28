import { assertNoDbError } from "@/lib/errors";
import { computeBudgetsWithRollover } from "@/lib/finance/budget";
import {
  addMonths,
  fiscalPeriodForMonth,
  fiscalPeriodOf,
  toISODate,
  todayOf,
} from "@/lib/finance/period";
import { notificationHref } from "@/lib/notifications/format";
import {
  buildBudgetThresholdNotifications,
  buildDailyReminderNotifications,
  buildRecurringReminderNotifications,
  type NotificationCandidate,
  type RecurringRuleLite,
} from "@/lib/notifications/rules";
import { resolveNotificationPrefs } from "@/lib/notifications/prefs";
import {
  getVapidConfigFromEnv,
  pushPayloadFromNotification,
  sendWebPush,
  type PushSubscriptionRow,
} from "@/lib/notifications/web-push";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

type BudgetRow = { category_id: string | null; amount: number; rollover: boolean };
type TxnRow = { type: "expense" | "income" | "transfer"; category_id: string | null; amount: number };

/**
 * Kirim notifikasi push (Web Push) untuk notifikasi yang BARU dibuat ke semua
 * perangkat pengguna yang berlangganan. Preferensi jenis notifikasi (budget,
 * tagihan rutin, catat harian) adalah preferensi akun di `profiles.meta`
 * dan sudah menyaring kandidat sebelum sampai ke sini; kolom lama
 * `budget_enabled`/`recurring_enabled` per perangkat tidak dipakai lagi.
 * Best-effort: kegagalan jaringan/push tidak pernah menggagalkan pemanggil.
 * Langganan yang sudah mati (404/410) dihapus otomatis.
 */
export async function sendPushForNotifications(
  supabase: SB,
  userId: string,
  items: { kind: string; title: string; body: string | null; url: string; tag: string }[],
  options: { vapid?: ReturnType<typeof getVapidConfigFromEnv>; fetchImpl?: typeof fetch } = {},
): Promise<{ sent: number; failed: number; removed: number }> {
  const empty = { sent: 0, failed: 0, removed: 0 };
  if (items.length === 0) return empty;
  const vapid = options.vapid === undefined ? getVapidConfigFromEnv() : options.vapid;
  if (!vapid) return empty;

  const subscriptions: PushSubscriptionRow[] = [];
  try {
    const { data, error } = await supabase
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .eq("user_id", userId);
    if (error) return empty;
    subscriptions.push(...((data ?? []) as PushSubscriptionRow[]));
  } catch {
    return empty;
  }
  if (subscriptions.length === 0) return empty;

  let sent = 0;
  let failed = 0;
  let removed = 0;

  for (const subscription of subscriptions) {
    for (const item of items) {
      const payload = pushPayloadFromNotification(item);
      const res = await sendWebPush(subscription, payload, { vapid, fetchImpl: options.fetchImpl });
      if (res.ok) {
        sent += 1;
        continue;
      }
      failed += 1;
      if (res.gone) {
        try {
          await supabase.from("push_subscriptions").delete().eq("id", subscription.id).eq("user_id", userId);
          removed += 1;
        } catch {
          // abaikan
        }
        break;
      }
    }
  }

  return { sent, failed, removed };
}

/**
 * Buat notifikasi yang belum ada:
 * - ambang budget 80% / 100% untuk periode berjalan (termasuk rollover),
 * - pengingat aturan berulang yang jatuh tempo sesuai `remind_days_before`,
 * - pengingat catat harian (hanya saat diminta cron `dailyReminder: true` dan
 *   bila pengguna mengaktifkan "Pengingat catat harian" di Pengaturan).
 *
 * Preferensi akun di `profiles.meta.notifPrefs` menyaring jenis yang dibuat
 * (berlaku juga untuk push): `budget: false` menonaktifkan peringatan budget,
 * `recurring: false` menonaktifkan pengingat tagihan rutin, `daily: true`
 * mengaktifkan pengingat catat harian.
 *
 * Idempoten: kandidat yang `key`-nya sudah tersimpan dilewati, dan unique
 * constraint `(user_id, key)` menangani balapan insert. Mengembalikan jumlah
 * notifikasi baru yang berhasil dibuat.
 */
export async function generateNotifications(
  supabase: SB,
  userId: string,
  now: Date = new Date(),
  options: { push?: boolean; dailyReminder?: boolean; todayISO?: string } = {},
): Promise<{ created: number }> {
  const today = todayOf(now);
  // Penjadwal mengirim tanggal WIB eksplisit (server produksi berjalan di UTC).
  const todayISO =
    options.todayISO && /^\d{4}-\d{2}-\d{2}$/.test(options.todayISO) ? options.todayISO : toISODate(today);

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("month_start_day, meta")
    .eq("id", userId)
    .maybeSingle();
  assertNoDbError(profileError, "notification profile");
  const monthStartDay = profile?.month_start_day ?? 1;
  const prefs = resolveNotificationPrefs((profile as { meta?: unknown } | null)?.meta);

  const period = fiscalPeriodOf(today, monthStartDay);
  const prevPeriod = fiscalPeriodForMonth(addMonths(period.monthStart, -1), monthStartDay);

  const [
    { data: budgetRows, error: budgetError },
    { data: prevBudgetRows, error: prevBudgetError },
    { data: txRows, error: txError },
    { data: prevTxRows, error: prevTxError },
    { data: categoryRows, error: categoryError },
    { data: ruleRows, error: ruleError },
  ] = await Promise.all([
    supabase
      .from("budgets")
      .select("category_id, amount, rollover")
      .eq("user_id", userId)
      .eq("month", period.monthISO),
    supabase
      .from("budgets")
      .select("category_id, amount, rollover")
      .eq("user_id", userId)
      .eq("month", prevPeriod.monthISO),
    supabase
      .from("transactions")
      .select("type, category_id, amount")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .gte("date", toISODate(period.start))
      .lte("date", toISODate(period.end)),
    supabase
      .from("transactions")
      .select("type, category_id, amount")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .gte("date", toISODate(prevPeriod.start))
      .lte("date", toISODate(prevPeriod.end)),
    supabase.from("categories").select("id, name").eq("user_id", userId),
    supabase
      .from("recurring_rules")
      .select("id, name, next_run, remind_days_before, active")
      .eq("user_id", userId)
      .eq("active", true),
  ]);
  assertNoDbError(budgetError, "notification budgets");
  assertNoDbError(prevBudgetError, "notification previous budgets");
  assertNoDbError(txError, "notification transactions");
  assertNoDbError(prevTxError, "notification previous transactions");
  assertNoDbError(categoryError, "notification categories");
  assertNoDbError(ruleError, "notification recurring rules");

  const categoryNames = new Map(
    ((categoryRows ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]),
  );

  const progress = computeBudgetsWithRollover({
    currentBudgets: (budgetRows ?? []) as BudgetRow[],
    previousBudgets: (prevBudgetRows ?? []) as BudgetRow[],
    currentTransactions: (txRows ?? []) as TxnRow[],
    previousTransactions: (prevTxRows ?? []) as TxnRow[],
    nameOf: (id) => (id === null ? "Total" : categoryNames.get(id) ?? "Kategori"),
  });

  // Pengingat harian hanya dibuat oleh penjadwal (cron) agar tidak muncul pagi
  // hari saat pengguna belum sempat mencatat; bila hari ini sudah ada transaksi
  // (jenis apa pun, tidak terhapus) pengingat tidak perlu dibuat.
  let hasTransactionToday = true;
  const wantDaily = Boolean(options.dailyReminder) && prefs.daily;
  if (wantDaily) {
    const { count: todayCount, error: todayError } = await supabase
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("deleted_at", null)
      .eq("date", todayISO);
    assertNoDbError(todayError, "notification today transactions");
    hasTransactionToday = (todayCount ?? 0) > 0;
  }

  const candidates: NotificationCandidate[] = [
    ...(prefs.budget ? buildBudgetThresholdNotifications(progress, period.monthISO) : []),
    ...buildDailyReminderNotifications({ enabled: wantDaily, hasTransactionToday, todayISO }),
    ...(prefs.recurring
      ? buildRecurringReminderNotifications((ruleRows ?? []) as RecurringRuleLite[], todayISO)
      : []),
  ];
  if (candidates.length === 0) return { created: 0 };

  const { data: existingRows, error: existingError } = await supabase
    .from("notifications")
    .select("key")
    .eq("user_id", userId)
    .in(
      "key",
      candidates.map((c) => c.key),
    );
  assertNoDbError(existingError, "notification existing keys");

  const existingKeys = new Set(((existingRows ?? []) as { key: string }[]).map((r) => r.key));
  let created = 0;
  const createdItems: { kind: string; title: string; body: string | null; url: string; tag: string }[] = [];
  for (const candidate of candidates) {
    if (existingKeys.has(candidate.key)) continue;
    const { error } = await supabase.from("notifications").insert({
      user_id: userId,
      kind: candidate.kind,
      key: candidate.key,
      title: candidate.title,
      body: candidate.body,
      payload: candidate.payload,
      read_at: null,
    });
    if (!error) {
      created += 1;
      createdItems.push({
        kind: candidate.kind,
        title: candidate.title,
        body: candidate.body,
        url: notificationHref(candidate.kind, candidate.payload),
        tag: candidate.key,
      });
      continue;
    }
    // Balapan dengan proses lain (mis. cron): baris dengan key sama sudah ada.
    if (error.code === "23505") continue;
    assertNoDbError(error, "notification insert");
  }

  // Kirim push untuk notifikasi yang benar-benar baru (best-effort).
  if (createdItems.length > 0 && options.push !== false) {
    try {
      await sendPushForNotifications(supabase, userId, createdItems);
    } catch {
      // push bersifat pelengkap; notifikasi in-app sudah tersimpan
    }
  }

  return { created };
}
