import { formatRupiah, formatShortDate } from "./format";
import { daysLeftIn, fiscalPeriodOf, todayOf } from "./period";

export interface DailySafeResult {
  /** Nominal aman dipakai per hari (sudah dibulatkan ke bawah) */
  amount: number;
  /** Hari tersisa termasuk hari ini */
  daysLeft: number;
  /** Sisa budget periode (bisa negatif) */
  remaining: number;
  /** Hari terakhir periode keuangan */
  periodEnd: Date;
  /** Apakah user punya budget total di periode ini */
  hasBudget: boolean;
}

/**
 * "Sisa uang harian yang aman dipakai" = sisa budget / sisa hari.
 *
 * `spentThisPeriod` harus sudah termasuk pengeluaran hari ini.
 * Pembulatan ke bawah ke ratusan rupiah supaya angkanya enak dibaca;
 * pembulatan hanya berlaku untuk nilai positif.
 */
export function dailySafeToSpend(input: {
  now: Date;
  monthStartDay: number;
  totalBudget: number | null;
  spentThisPeriod: number;
}): DailySafeResult {
  // `now` dianggap waktu lokal perangkat; ubah jadi tanggal murni.
  const today = todayOf(input.now);
  const period = fiscalPeriodOf(today, input.monthStartDay);
  const daysLeft = daysLeftIn(today, period);

  if (input.totalBudget === null) {
    return { amount: 0, daysLeft, remaining: 0, periodEnd: period.end, hasBudget: false };
  }

  const remaining = input.totalBudget - input.spentThisPeriod;
  const amount = remaining > 0 ? Math.floor(remaining / daysLeft / 100) * 100 : remaining;

  return { amount, daysLeft, remaining, periodEnd: period.end, hasBudget: true };
}

/** Kalimat santai untuk kartu utama dashboard. */
export function dailySafeSentence(result: DailySafeResult): string {
  if (!result.hasBudget) {
    return "Atur budget periode ini dulu, nanti HB Wallet hitung jatah harianmu.";
  }
  if (result.remaining < 0) {
    return `Yah, budget periode ini sudah lewat ${formatRupiah(-result.remaining)}. Santai, periode depan kita atur ulang.`;
  }
  if (result.amount <= 0) {
    return `Budget hampir habis, sisa ${formatRupiah(result.remaining)} sampai ${formatShortDate(result.periodEnd)}.`;
  }
  return `Aman dipakai hari ini ${formatRupiah(result.amount)} · sisa ${result.daysLeft} hari sampai ${formatShortDate(result.periodEnd)}`;
}
