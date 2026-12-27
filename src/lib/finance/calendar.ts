import {
  MONTHS_ID,
  dayUTC,
  daysInMonth,
  parseISODate,
  shiftMonth,
  toISODate,
} from "./period";

/** Nama hari singkat, mulai Senin (kalender Indonesia). */
export const WEEKDAYS_ID_SHORT = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"] as const;

/** Nama hari lengkap, indeks mengikuti `Date.getUTCDay()` (Minggu = 0). */
export const WEEKDAYS_ID = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
] as const;

export type CalendarCell = { iso: string; day: number } | null;

/**
 * Susun sel kalender satu bulan dengan Senin sebagai hari pertama.
 * `null` dipakai untuk sel kosong sebelum tanggal 1 dan setelah akhir bulan
 * supaya baris selalu genap 7 kolom.
 */
export function monthCalendar(year: number, monthIndex: number): CalendarCell[] {
  const first = dayUTC(year, monthIndex, 1);
  const offset = (first.getUTCDay() + 6) % 7; // Senin = 0 ... Minggu = 6
  const total = daysInMonth(year, monthIndex);

  const cells: CalendarCell[] = Array.from({ length: offset }, () => null);
  for (let day = 1; day <= total; day++) {
    cells.push({ iso: toISODate(dayUTC(year, monthIndex, day)), day });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** Ambil tahun & bulan (0-based) dari tanggal ISO YYYY-MM-DD. */
export function monthOfISODate(iso: string): { year: number; month: number } {
  const d = parseISODate(iso);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

/** "Desember 2026" */
export function monthTitleID(year: number, monthIndex: number): string {
  return `${MONTHS_ID[monthIndex]} ${year}`;
}

/** "Minggu" untuk tanggal ISO YYYY-MM-DD. */
export function weekdayID(iso: string): string {
  return WEEKDAYS_ID[parseISODate(iso).getUTCDay()];
}

/** Geser bulan tampilan kalender. */
export function shiftCalendarMonth(
  view: { year: number; month: number },
  delta: number,
): { year: number; month: number } {
  return shiftMonth(view.year, view.month, delta);
}
