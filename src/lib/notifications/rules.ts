import type { BudgetProgress } from "@/lib/finance/budget";
import {
  detectThresholdCrossings,
  thresholdMessage,
  thresholdNotificationKey,
} from "@/lib/finance/budget";
import { addDays, parseISODate, toISODate } from "@/lib/finance/period";
import { formatRupiah } from "@/lib/finance/format";
import { formatDateID } from "@/lib/finance/range";

/**
 * Kandidat notifikasi yang akan disimpan ke tabel `notifications`.
 * `key` unik per pengguna (unique (user_id, key)) sehingga pembuatan berulang
 * tidak menggandakan notifikasi.
 */
export interface NotificationCandidate {
  kind: "budget_threshold" | "recurring_due" | "daily_reminder" | "debt_due";
  key: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
}

/** Notifikasi ambang budget (80% / 100%) untuk satu periode. */
export function buildBudgetThresholdNotifications(
  progress: BudgetProgress[],
  monthISO: string,
): NotificationCandidate[] {
  const events = detectThresholdCrossings(progress);
  const out: NotificationCandidate[] = [];
  for (const event of events) {
    const item = progress.find((p) => p.categoryId === event.categoryId);
    if (!item) continue;
    const message = thresholdMessage(item, event.level);
    out.push({
      kind: "budget_threshold",
      key: thresholdNotificationKey(event.categoryId, event.level, monthISO),
      title: message.title,
      body: message.body,
      payload: {
        href: "/budget",
        category_id: event.categoryId,
        level: event.level,
        month: monthISO,
        percent: item.percent,
      },
    });
  }
  return out;
}

/**
 * Pengingat mencatat harian: dibuat hanya untuk pengguna yang mengaktifkan
 * "Pengingat catat harian" dan yang belum mencatat transaksi apa pun hari ini.
 * Satu notifikasi per hari (key memuat tanggal), jadi idempoten.
 */
export function buildDailyReminderNotifications(params: {
  enabled: boolean;
  hasTransactionToday: boolean;
  todayISO: string;
}): NotificationCandidate[] {
  if (!params.enabled || params.hasTransactionToday) return [];
  return [
    {
      kind: "daily_reminder",
      key: `daily_reminder:${params.todayISO}`,
      title: "Belum ada catatan hari ini",
      body: "Catat pengeluaran atau pemasukan hari ini supaya saldo dan budget tetap akurat.",
      payload: { href: "/transaksi/baru", date: params.todayISO },
    },
  ];
}

export interface DebtReminderLite {
  id: string;
  kind: "debt" | "receivable";
  counterparty: string;
  amount: number;
  due_date: string | null;
  settled_at: string | null;
}

/** Diingatkan mulai H-3 sebelum jatuh tempo, dan tetap diingatkan sampai 7 hari setelah lewat. */
export const DEBT_REMINDER_DAYS_BEFORE = 3;
export const DEBT_REMINDER_OVERDUE_DAYS = 7;

/**
 * Pengingat jatuh tempo utang/piutang: satu notifikasi per (catatan, tanggal
 * jatuh tempo) sehingga idempoten dan tidak menagih berulang tiap hari.
 * Catatan yang sudah lunas atau tanpa jatuh tempo dilewati.
 */
export function buildDebtDueReminders(
  debts: DebtReminderLite[],
  todayISO: string,
  options: { hideAmounts?: boolean } = {},
): NotificationCandidate[] {
  const hideAmounts = options.hideAmounts ?? true;
  const today = parseISODate(todayISO);
  const out: NotificationCandidate[] = [];
  for (const debt of debts) {
    if (debt.settled_at || !debt.due_date) continue;
    const days = Math.round((parseISODate(debt.due_date).getTime() - today.getTime()) / 86_400_000);
    if (days > DEBT_REMINDER_DAYS_BEFORE || days < -DEBT_REMINDER_OVERDUE_DAYS) continue;

    const subject = debt.kind === "debt" ? `Utang ke ${debt.counterparty}` : `Piutang dari ${debt.counterparty}`;
    const timing =
      days === 0
        ? "jatuh tempo hari ini"
        : days > 0
          ? `jatuh tempo ${days} hari lagi`
          : `terlambat ${Math.abs(days)} hari`;
    const timingText = `${timing.charAt(0).toUpperCase()}${timing.slice(1)} (${formatDateID(debt.due_date)}).`;
    const body = hideAmounts ? timingText : `${formatRupiah(debt.amount)} · ${timing} (${formatDateID(debt.due_date)}).`;
    out.push({
      kind: "debt_due",
      key: `debt_due:${debt.id}:${debt.due_date}`,
      title: `${subject} ${days < 0 ? "terlambat" : "jatuh tempo"}`,
      body,
      payload: {
        href: "/utang",
        debt_id: debt.id,
        kind: debt.kind,
        due_date: debt.due_date,
        days,
      },
    });
  }
  return out;
}

export interface RecurringRuleLite {
  id: string;
  name: string;
  next_run: string;
  remind_days_before: number;
  active: boolean;
}

/**
 * Notifikasi pengingat aturan berulang yang jatuh tempo dalam
 * `remind_days_before` hari ke depan (termasuk hari ini). Bentuk `key` dan
 * judul mengikuti fungsi SQL `enqueue_recurring_reminders` agar tidak dobel
 * dengan pembuatan dari sisi database.
 */
export function buildRecurringReminderNotifications(
  rules: RecurringRuleLite[],
  todayISO: string,
): NotificationCandidate[] {
  const out: NotificationCandidate[] = [];
  for (const rule of rules) {
    if (!rule.active) continue;
    const days = Math.max(0, Math.min(30, Math.trunc(rule.remind_days_before)));
    const windowEnd = toISODate(addDays(parseISODate(todayISO), days));
    if (rule.next_run < todayISO || rule.next_run > windowEnd) continue;
    out.push({
      kind: "recurring_due",
      key: `recurring_due:${rule.id}:${rule.next_run}`,
      title: `Tagihan akan datang: ${rule.name}`,
      body: `Dijadwalkan ${formatDateID(rule.next_run)}.`,
      payload: {
        href: "/berulang",
        recurring_id: rule.id,
        next_run: rule.next_run,
      },
    });
  }
  return out;
}
