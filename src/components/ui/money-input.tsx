"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";

import { cn } from "@/lib/cn";

/**
 * Input nominal rupiah: menampilkan titik ribuan sambil mengetik, tetapi
 * mengirim angka mentah lewat input hidden. Gaya blok besar bergaya
 * neo-brutalism agar nominal jadi fokus utama form.
 */
export function MoneyInput({
  name,
  id,
  defaultValue = 0,
  placeholder = "0",
  allowNegative = false,
  className,
  autoFocus,
  onChange,
}: {
  name: string;
  id?: string;
  defaultValue?: number;
  placeholder?: string;
  allowNegative?: boolean;
  className?: string;
  autoFocus?: boolean;
  /** Nilai numerik mentah (bertanda) setiap kali berubah — opsional. */
  onChange?: (value: number) => void;
}) {
  const [raw, setRaw] = useState(() => String(Math.trunc(defaultValue) || 0));

  const negative = allowNegative && raw.startsWith("-");
  const digits = raw.replace(/[^\d]/g, "");
  const display = digits ? new Intl.NumberFormat("id-ID").format(Number(digits)) : "";

  function handleChange(value: string) {
    const cleaned = value.replace(/[^\d]/g, "").slice(0, 15);
    const next = negative && cleaned ? `-${cleaned}` : cleaned;
    setRaw(next);
    onChange?.(Number(next || 0));
  }

  function toggleSign() {
    setRaw((prev) => {
      const next = prev.startsWith("-") ? prev.slice(1) : `-${prev || "0"}`;
      onChange?.(Number(next || 0));
      return next;
    });
  }

  return (
    <div
      className={cn(
        "flex min-h-16 items-center gap-2 rounded-2xl border-2 border-border bg-surface px-3 shadow-nb transition-[box-shadow,border-color,background-color] focus-within:bg-accent-soft focus-within:shadow-nb-lg",
        className,
      )}
    >
      <span
        className={cn(
          "grid h-9 shrink-0 place-items-center rounded-lg border-2 border-ink px-2 font-display text-sm font-bold select-none",
          negative ? "bg-block-red text-ink" : "bg-accent text-ink",
        )}
        aria-hidden
      >
        Rp
      </span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        value={display}
        placeholder={placeholder}
        onChange={(e) => handleChange(e.target.value)}
        className="tabular min-h-14 w-full min-w-0 bg-transparent py-2 font-display text-2xl font-bold tracking-tight text-fg placeholder:text-muted/45 focus:outline-none"
      />
      {allowNegative ? (
        <button
          type="button"
          onClick={toggleSign}
          aria-label={negative ? "Ubah jadi positif" : "Ubah jadi negatif"}
          title={negative ? "Ubah jadi positif" : "Ubah jadi negatif"}
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-xl border-2 border-border transition active:translate-x-[1px] active:translate-y-[1px]",
            negative
              ? "bg-block-red text-ink shadow-ink-xs"
              : "bg-surface-2 text-fg shadow-nb-xs hover:text-fg",
          )}
        >
          {negative ? <Minus aria-hidden className="size-4 stroke-[2.8]" /> : <Plus aria-hidden className="size-4 stroke-[2.8]" />}
        </button>
      ) : null}
      <input type="hidden" name={name} value={negative && digits ? `-${digits}` : digits || "0"} />
    </div>
  );
}
