"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Scale, TriangleAlert } from "lucide-react";

import { Money } from "@/components/privacy/privacy-provider";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { cn } from "@/lib/cn";
import { formatRupiah } from "@/lib/finance/format";
import { adjustWalletBalance } from "@/lib/wallets/actions";

/**
 * Form rekonsiliasi saldo dompet: pengguna memasukkan saldo asli di bank /
 * e-wallet, aplikasi menghitung selisih terhadap saldo tercatat lalu
 * mencatatnya sebagai satu transaksi pemasukan/pengeluaran penyesuaian.
 */
export function AdjustBalance({
  walletId,
  walletName,
  currentBalance,
  archived = false,
}: {
  walletId: string;
  walletName: string;
  currentBalance: number;
  archived?: boolean;
}) {
  const router = useRouter();
  const [actual, setActual] = useState<number>(currentBalance);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const delta = Math.trunc(actual) - currentBalance;
  const preview = useMemo(() => {
    if (delta === 0) {
      return {
        kind: "same" as const,
        text: "Saldo tercatat sudah sama dengan saldo asli.",
      };
    }
    if (delta > 0) {
      return {
        kind: "income" as const,
        text: `Selisih +${formatRupiah(delta)} akan dicatat sebagai pemasukan penyesuaian.`,
      };
    }
    return {
      kind: "expense" as const,
      text: `Selisih −${formatRupiah(Math.abs(delta))} akan dicatat sebagai pengeluaran penyesuaian.`,
    };
  }, [delta]);

  if (archived) return null;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || delta === 0) return;
    setMessage(null);
    const formData = new FormData();
    formData.set("wallet_id", walletId);
    formData.set("actual_balance", String(Math.trunc(actual)));
    startTransition(async () => {
      try {
        const res = await adjustWalletBalance(undefined, formData);
        if (res?.ok) {
          setMessage({ ok: true, text: res.message ?? "Saldo disesuaikan." });
          setRevision((value) => value + 1);
          setActual(actual);
          router.refresh();
        } else {
          setMessage({
            ok: false,
            text:
              res?.message ??
              res?.fields?.actual_balance ??
              res?.fields?.wallet_id ??
              "Gagal menyesuaikan saldo.",
          });
        }
      } catch {
        setMessage({
          ok: false,
          text: "Gagal menyesuaikan saldo. Periksa koneksi lalu coba lagi.",
        });
      }
    });
  }

  return (
    <section
      aria-label="Sesuaikan saldo dompet"
      className="rounded-card border-2 border-border bg-surface p-5 shadow-nb"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-block-blue text-ink shadow-nb-xs"
        >
          <Scale className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-bold text-fg">Sesuaikan saldo</h2>
          <p className="mt-1 text-xs text-muted">
            Samakan dengan saldo asli di bank/e-wallet. Selisihnya dicatat otomatis sebagai satu
            transaksi penyesuaian.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <p className="text-xs font-semibold text-muted">
          Saldo tercatat sekarang: <Money amount={currentBalance} />
        </p>

        <Field
          label={`Saldo asli ${walletName}`}
          htmlFor="adjust-actual-balance"
          hint="Boleh 0. Tekan tombol − bila saldonya minus (mis. kartu kredit)."
        >
          <MoneyInput
            key={`adjust-${revision}`}
            id="adjust-actual-balance"
            name="actual_balance"
            defaultValue={revision === 0 ? currentBalance : actual}
            allowNegative
            onChange={setActual}
            placeholder="0"
          />
        </Field>

        <p
          role="status"
          aria-live="polite"
          className={cn(
            "rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
            preview.kind === "same"
              ? "bg-surface-2 text-muted"
              : preview.kind === "income"
                ? "bg-block-green text-ink"
                : "bg-block-pink text-ink",
          )}
        >
          {preview.text}
        </p>

        {message ? (
          <div
            className={cn(
              "hb-enter flex items-start gap-2 rounded-xl border-2 border-ink px-3 py-2 text-xs font-semibold shadow-ink-xs",
              message.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
            )}
            role={message.ok ? "status" : "alert"}
          >
            {message.ok ? (
              <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />
            ) : (
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            )}
            <p className="min-w-0 flex-1">{message.text}</p>
          </div>
        ) : null}

        <Button
          type="submit"
          fullWidth
          loading={pending}
          disabled={delta === 0 || pending}
          leading={<CheckCircle2 aria-hidden className="size-4" />}
        >
          Sesuaikan saldo
        </Button>
      </form>
    </section>
  );
}
