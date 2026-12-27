import { addDays, parseISODate, toISODate } from "./period";
import { formatDateID } from "./range";
import type { Frequency } from "@/types/db";

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  daily: "Harian",
  weekly: "Mingguan",
  monthly: "Bulanan",
};

export const FREQUENCY_HINT: Record<Frequency, string> = {
  daily: "Setiap hari",
  weekly: "Setiap minggu",
  monthly: "Setiap bulan",
};

/**
 * Tanggal jatuh tempo berikutnya setelah `fromISO`, mengikuti frekuensi.
 * Bulanan dijepit ke akhir bulan agar 31 Jan + 1 bulan = 28/29 Feb, bukan
 * melompat ke Maret.
 */
export function nextRunDate(fromISO: string, frequency: Frequency): string {
  const d = parseISODate(fromISO);
  if (frequency === "daily") return toISODate(addDays(d, 1));
  if (frequency === "weekly") return toISODate(addDays(d, 7));

  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const lastDayNext = new Date(Date.UTC(y, m + 2, 0)).getUTCDate();
  return toISODate(new Date(Date.UTC(y, m + 1, Math.min(day, lastDayNext))));
}

/** "Hari ini" / "Besok" / "3 hari lagi" / "Terlambat 2 hari" untuk jadwal berikutnya. */
export function nextRunLabel(nextRunISO: string, todayISO: string): string {
  const diff = Math.round(
    (parseISODate(nextRunISO).getTime() - parseISODate(todayISO).getTime()) / 86_400_000,
  );
  if (diff === 0) return "Hari ini";
  if (diff === 1) return "Besok";
  if (diff > 1) return `${diff} hari lagi`;
  if (diff === -1) return "Terlambat 1 hari";
  return `Terlambat ${Math.abs(diff)} hari`;
}

/** Benar bila jadwal berikutnya sudah jatuh tempo (hari ini atau sebelumnya). */
export function isDue(nextRunISO: string, todayISO: string): boolean {
  return nextRunISO <= todayISO;
}

/** Ringkasan jadwal: "Setiap bulan · berikutnya 25 Januari 2027". */
export function scheduleSummary(nextRunISO: string, frequency: Frequency): string {
  return `${FREQUENCY_HINT[frequency].toLowerCase()} · berikutnya ${formatDateID(nextRunISO)}`;
}
