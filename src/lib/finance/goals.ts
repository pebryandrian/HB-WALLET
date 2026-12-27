import { parseISODate } from "./period";

export type GoalStatus = "belum" | "hampir" | "tercapai";

export interface GoalLike {
  target_amount: number;
  saved_amount: number;
  target_date: string | null;
  archived?: boolean;
}

/** Rasio terkumpul 0..1 (dibatasi agar bilah progres tidak melebihi 100%). */
export function goalRatio(goal: Pick<GoalLike, "target_amount" | "saved_amount">): number {
  if (goal.target_amount <= 0) return 0;
  return Math.max(0, Math.min(1, goal.saved_amount / goal.target_amount));
}

export function goalPercent(goal: Pick<GoalLike, "target_amount" | "saved_amount">): number {
  return Math.round(goalRatio(goal) * 100);
}

export function goalStatus(goal: Pick<GoalLike, "target_amount" | "saved_amount">): GoalStatus {
  const ratio = goalRatio(goal);
  if (ratio >= 1) return "tercapai";
  if (ratio >= 0.8) return "hampir";
  return "belum";
}

export function goalRemaining(goal: Pick<GoalLike, "target_amount" | "saved_amount">): number {
  return Math.max(0, goal.target_amount - goal.saved_amount);
}

/** Sisa hari menuju tenggat (negatif = lewat). `null` bila tanpa tenggat. */
export function goalDaysLeft(targetDate: string | null, todayISO: string): number | null {
  if (!targetDate) return null;
  return Math.round(
    (parseISODate(targetDate).getTime() - parseISODate(todayISO).getTime()) / 86_400_000,
  );
}

/**
 * Saran tabungan per bulan agar target tercapai tepat waktu. `null` bila
 * tanpa tenggat atau tenggatnya sudah lewat.
 */
export function goalMonthlySuggestion(goal: GoalLike, todayISO: string): number | null {
  const days = goalDaysLeft(goal.target_date, todayISO);
  if (days === null || days <= 0) return null;
  const remaining = goalRemaining(goal);
  if (remaining <= 0) return 0;
  const months = Math.max(1, Math.ceil(days / 30));
  return Math.ceil(remaining / months);
}

/** "3 bulan lagi" / "Lewat 5 hari" / "Jatuh tempo hari ini". */
export function goalDeadlineLabel(targetDate: string | null, todayISO: string): string | null {
  if (!targetDate) return null;
  const days = goalDaysLeft(targetDate, todayISO) ?? 0;
  if (days < 0) return `Lewat ${Math.abs(days)} hari`;
  if (days === 0) return "Jatuh tempo hari ini";
  if (days < 30) return `${days} hari lagi`;
  const months = Math.round(days / 30);
  if (months < 12) return `± ${months} bulan lagi`;
  const years = (days / 365).toFixed(days % 365 === 0 ? 0 : 1).replace(".", ",");
  return `± ${years} tahun lagi`;
}
