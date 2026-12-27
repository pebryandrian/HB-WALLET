/**
 * Utilitas tanggal untuk "bulan keuangan" yang bisa dimulai di tanggal gajian.
 *
 * Konvensi (satu-satunya sumber kebenaran, dipakai app + SQL):
 *
 *   Periode berlabel M = [tanggal gajian bulan M-1] s/d [sehari sebelum gajian M]
 *
 *   Contoh gajian tanggal 25:
 *     label Januari 2026   = 25 Des 2025 s/d 24 Jan 2026
 *     label Februari 2026  = 25 Jan 2026 s/d 24 Feb 2026
 *
 *   budgets.month = "2026-01-01" mengacu ke rentang label Januari di atas.
 *
 *   Gajian tanggal 1 = bulan kalender biasa (label Januari = 1–31 Jan).
 *
 * Representasi tanggal: tengah malam UTC (`Date.UTC`) supaya tidak bergeser
 * karena zona waktu perangkat.
 */

export interface DateRange {
  start: Date;
  end: Date;
}

export interface FiscalPeriod extends DateRange {
  /** Tanggal 1 bulan label periode */
  monthStart: Date;
  /** Label bulan, format YYYY-MM-01 */
  monthISO: string;
}

/** Bangun tanggal murni dari komponen tahun, bulan (0-11), tanggal. */
export function dayUTC(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day));
}

export function toISODate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return dayUTC(y, m - 1, d);
}

/**
 * Geser (year, month) sebanyak `delta` bulan. Month 0-based.
 * Hasil dinormalisasi ke rentang 0..11, mis. shift(2026, 0, -1) = (2025, 11).
 */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const total = year * 12 + month + delta;
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 };
}

export function startOfMonth(d: Date): Date {
  return dayUTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

export function startOfDay(d: Date): Date {
  return dayUTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

export function addMonths(monthStart: Date, months: number): Date {
  const { year, month } = shiftMonth(monthStart.getUTCFullYear(), monthStart.getUTCMonth(), months);
  return dayUTC(year, month, 1);
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/** Tanggal gajian dijepit ke 1..28 supaya selalu valid di semua bulan. */
export function clampMonthStartDay(day: number): number {
  if (!Number.isFinite(day)) return 1;
  return Math.min(28, Math.max(1, Math.round(day)));
}
export function monthKey(d: Date | string): string {
  if (typeof d === "string") return d.slice(0, 7);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function buildPeriod(labelMonth: Date, day: number): FiscalPeriod {
  const m = startOfMonth(labelMonth);
  const Y = m.getUTCFullYear();
  const M = m.getUTCMonth(); // 0-based

  // Absolute month index of the label itself.
  const abs = Y * 12 + M;

  // Gajian tanggal 1 → bulan kalender biasa: M-01 .. akhir M.
  if (day === 1) {
    return {
      monthStart: m,
      start: dayUTC(Y, M, 1),
      end: dayUTC(Y, M + 1, 0),
      monthISO: toISODate(m),
    };
  }

  // Periode berlabel M = gajian M-1 .. (gajian M - 1).
  const prevY = Math.floor((abs - 1) / 12);
  const prevM = ((abs - 1) % 12 + 12) % 12;
  return {
    monthStart: m,
    start: dayUTC(prevY, prevM, day),
    end: dayUTC(Y, M, day - 1),
    monthISO: toISODate(m),
  };
}

/** Periode untuk label bulan tertentu (mis. monthStart = 2026-01-01). */
export function fiscalPeriodForMonth(monthStart: Date, monthStartDay: number): FiscalPeriod {
  return buildPeriod(monthStart, clampMonthStartDay(monthStartDay));
}

/** Periode keuangan yang memuat `now` (terima Date lokal atau tanggal murni). */
export function fiscalPeriodOf(now: Date, monthStartDay: number): FiscalPeriod {
  const day = clampMonthStartDay(monthStartDay);
  const today = startOfDay(now);
  if (day === 1) return buildPeriod(today, 1);

  const Y = today.getUTCFullYear();
  const M = today.getUTCMonth();

  // Cek tiga kandidat: label bulan lalu, bulan ini, dan bulan depan.
  const at = (delta: number) => {
    const t = shiftMonth(Y, M, delta);
    return buildPeriod(dayUTC(t.year, t.month, 1), day);
  };
  const candidates = [at(-1), at(0), at(1)];

  const match = candidates.find((p) => today >= p.start && today <= p.end);
  return match ?? candidates[1];
}

export function daysBetweenInclusive(from: Date, to: Date): number {
  const a = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const b = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  return Math.round((b - a) / 86_400_000) + 1;
}

/** Hari ke berapa dalam periode (1-based). */
export function dayOfPeriod(now: Date, period: DateRange): number {
  return daysBetweenInclusive(period.start, startOfDay(now));
}

/** Hari tersisa termasuk hari ini (minimal 1). */
export function daysLeftIn(now: Date, period: DateRange): number {
  return Math.max(1, daysBetweenInclusive(startOfDay(now), period.end));
}

export function isWithin(dateISO: string, range: DateRange): boolean {
  const iso = dateISO.slice(0, 10);
  return iso >= toISODate(range.start) && iso <= toISODate(range.end);
}

/** "Hari ini" di kalender lokal perangkat, dikembalikan sebagai tanggal murni. */
export function todayOf(now: Date = new Date()): Date {
  return dayUTC(now.getFullYear(), now.getMonth(), now.getDate());
}

export const MONTHS_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

/** "Januari 2026" */
export function periodLabel(monthStart: Date): string {
  return `${MONTHS_ID[monthStart.getUTCMonth()]} ${monthStart.getUTCFullYear()}`;
}

/** "25 Des s/d 24 Jan" */
export function periodRangeLabel(period: DateRange): string {
  const from = `${period.start.getUTCDate()} ${MONTHS_ID[period.start.getUTCMonth()].slice(0, 3)}`;
  const to = `${period.end.getUTCDate()} ${MONTHS_ID[period.end.getUTCMonth()].slice(0, 3)}`;
  return `${from} s/d ${to}`;
}
