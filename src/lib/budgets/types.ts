/** Status hasil aksi budget (dipakai form budget & onboarding). */
export type BudgetState =
  | { fields?: Record<string, string>; message?: string; ok?: boolean }
  | undefined;
