"use client";

import { Money } from "@/components/privacy/privacy-provider";

/**
 * Padanan JSX dari `budgetStatusLine`: kalimat sisa/lewat budget dengan nominal
 * yang ikut mode privasi. Dipakai di halaman Budget dan budget bersama.
 */
export function BudgetStatusText({
  remaining,
  ratio,
}: {
  remaining: number;
  ratio: number;
}) {
  const value = Math.abs(remaining);
  if (ratio >= 1) {
    return (
      <>
        Lewat <Money amount={value} />
      </>
    );
  }
  if (ratio >= 0.8) {
    return (
      <>
        Hampir habis — sisa <Money amount={value} />
      </>
    );
  }
  return (
    <>
      Sisa <Money amount={value} />
    </>
  );
}
