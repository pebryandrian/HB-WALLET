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
  buildDebtDueReminders,
  buildRecurringReminderNotifications,
  type DebtReminderLite,
  type NotificationCandidate,
  type RecurringRuleLite,
} from "@/lib/notifications/rules";
import { resolveNotificationPrefs } from "@/lib/notifications/prefs";
import {
  getNativePushConfigFromEnv,
  isNativePlatformConfigured,
  nativePushPayloadFromNotification,
  sendNativePush,
  type ApnsTransport,
  type NativePushConfig,
  type NativePushPlatform,
} from "@/lib/notifications/native-push";
import {
  getVapidConfigFromEnv,
  pushPayloadFromNotification,
  sendWebPush,
  type PushSubscriptionRow,
} from "@/lib/notifications/web-push";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

type BudgetRow = { category_id: string | null; amount: number; rollover: boolean };
type TxnRow = { type: "expense" | "income" | "transfer"; category_id: string | null; amount: number };

type NativeTokenRow = { id: string; user_id: string; platform: NativePushPlatform; token: string };

/**
 * Kirim notifikasi push untuk notifikasi yang BARU dibuat ke semua perangkat
 * pengguna yang berlangganan: Web Push (PWA/browser) DAN push native (FCM
 * Android / APNs iOS). Preferensi jenis notifikasi (budget, tagihan rutin,
 * catat harian) adalah preferensi akun di `profiles.meta` dan sudah menyaring
 * kandidat sebelum sampai ke sini; kolom lama `budget_enabled`/`recurring_enabled`
 * per perangkat tidak dipakai lagi.
 * Best-effort: kegagalan jaringan/push tidak pernah menggagalkan pemanggil.
 * Langganan/token yang sudah mati (404/410/UNREGISTERED) dihapus otomatis.
 * Tabel `native_push_tokens` yang belum ada (migrasi 0013 belum diterapkan)
 * dilewati tanpa menggagalkan Web Push.
 */
export async function sendPushForNotifications(
  supabase: SB,
  userId: string,
  items: { kind: string; title: string; body: string | null; url: string; tag: string }[],
  options: {
    vapid?: ReturnType<typeof getVapidConfigFromEnv>;
    native?: NativePushConfig;
    fetchImpl?: typeof fetch;
    apnsTransport?: ApnsTransport;
  } = {},
): Promise<{ sent: number; failed: number; removed: number }> {
  const empty = { sent: 0, failed: 0, removed: 0 };
  if (items.length === 0) return empty;
  const vapid = options.vapid === undefined ? getVapidConfigFromEnv() : options.vapid;
  const native = options.native === undefined ? getNativePushConfigFromEnv() : options.native;
  const hasNative = Boolean(native.fcm || native.apns);
  if (!vapid && !hasNative) return empty;

  let sent = 0;
  let failed = 0;
  let removed = 0;

  if (vapid) {
    const subscriptions: PushSubscriptionRow[] = [];
    try {
      const { data, error } = await supabase
        .from("push_subscriptions")
        .select("id, user_id, endpoint, p256dh, auth")
        .eq("user_id", userId);
      if (!error) subscriptions.push(...((data ?? []) as PushSubscriptionRow[]));
    } catch {
      // abaikan — lanjut ke push native bila ada
    }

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
  }

  if (hasNative) {
    const tokens: NativeTokenRow[] = [];
    try {
      const { data, error } = await supabase
        .from("native_push_tokens")
        .select("id, user_id, platform, token")
        .eq("user_id", userId);
      if (!error) tokens.push(...((data ?? []) as NativeTokenRow[]));
    } catch {
      // migrasi 0013 belum diterapkan atau query gagal: lewati push native
    }

    for (const row of tokens) {
      if (!isNativePlatformConfigured(native, row.platform)) continue;
      for (const item of items) {
        const payload = nativePushPayloadFromNotification(item);
        const res = await sendNativePush(row.platform, row.token, payload, native, {
          fetchImpl: options.fetchImpl,
          apnsTransport: options.apnsTransport,
        });
        if (res.ok) {
          sent += 1;
          continue;
        }
        failed += 1;
        if (res.gone) {
          try {
            await supabase.from("native_push_tokens").delete().eq("id", row.id).eq("user_id", userId);
            removed += 1;
          } catch {
            // abaikan
          }
          break;
        }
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
 * `recurring: false` menonaktifkan pengingat tagihan rutin, `debt: false`
 * menonaktifkan pengingat jatuh tempo utang/piutang, `daily: true`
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
    { data: debtRows, error: debtError },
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
    supabase
      .from("debts")
      .select("id, kind, counterparty, amount, due_date, settled_at")
      .eq("user_id", userId),
  ]);
  assertNoDbError(budgetError, "notification budgets");
  assertNoDbError(prevBudgetError, "notification previous budgets");
  assertNoDbError(txError, "notification transactions");
  assertNoDbError(prevTxError, "notification previous transactions");
  assertNoDbError(categoryError, "notification categories");
  assertNoDbError(ruleError, "notification recurring rules");
  assertNoDbError(debtError, "notification debts");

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
    ...(prefs.debt
      ? buildDebtDueReminders((debtRows ?? []) as DebtReminderLite[], todayISO, {
          hideAmounts: prefs.hideAmounts,
        })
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
