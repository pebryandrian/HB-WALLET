import { Wifi } from "lucide-react";

import { OfflineAwareLink } from "@/components/offline/offline-aware-link";
import { Money } from "@/components/privacy/privacy-provider";
import { cn } from "@/lib/cn";
import { renderIcon } from "@/lib/icons";
import {
  WALLET_CARD_GRADIENT,
  WALLET_TYPE_LABEL,
  isLiability,
  walletCardStyle,
  walletTypeIcon,
} from "@/lib/wallets/types";
import type { WalletType } from "@/types/db";

export type WalletCardFaceData = {
  id: string;
  name: string;
  type: WalletType;
  balance: number;
  color?: string | null;
  archived?: boolean;
};

/**
 * Muka kartu ala ATM untuk satu dompet: gradasi (bawaan jenis atau warna
 * manual), chip, ikon contactless, nama + jenis, saldo besar, dan nomor kartu
 * tersamar. Bila `href` diisi, seluruh muka kartu menjadi tautan.
 */
export function WalletCardFace({
  wallet,
  href,
  className,
}: {
  wallet: WalletCardFaceData;
  href?: string;
  className?: string;
}) {
  const liability = isLiability(wallet.type);
  // Empat karakter terakhir ID dompet — dekorasi nomor kartu, bukan data kartu asli.
  const cardSuffix = wallet.id.replace(/[^a-zA-Z0-9]/g, "").slice(-4).toUpperCase();
  const customStyle = walletCardStyle(wallet.color);

  const face = (
    <>
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-block-blue text-ink shadow-ink-xs">
            {renderIcon(walletTypeIcon(wallet.type), "size-5")}
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-base leading-tight font-bold tracking-wide uppercase">
              {wallet.name}
            </p>
            <p className="mt-0.5 truncate text-[11px] font-semibold text-ink/70">
              {WALLET_TYPE_LABEL[wallet.type]}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {wallet.archived ? (
            <span className="rounded-full border-2 border-ink bg-paper/80 px-2 py-0.5 text-[10px] font-bold text-ink">
              arsip
            </span>
          ) : null}
          <span aria-hidden className="grid size-7 place-items-center text-ink/75">
            <Wifi className="size-5 rotate-90 stroke-[2.4]" />
          </span>
        </div>
      </div>

      <div className="relative mt-5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <span
            aria-hidden
            className="relative grid h-8 w-12 place-items-center overflow-hidden rounded-lg border-2 border-ink bg-gradient-to-br from-[#ffe9a8] via-[#f6c744] to-[#d19a1e] shadow-ink-xs"
          >
            <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-ink/30" />
            <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-ink/30" />
            <span className="h-4 w-7 rounded border-2 border-ink/35" />
          </span>
          <p className="mt-3 text-[10px] font-bold tracking-[0.18em] text-ink/65 uppercase">
            Saldo
          </p>
          <p
            className={cn(
              "tabular mt-0.5 font-display text-2xl leading-none font-bold sm:text-[1.75rem]",
              wallet.balance < 0 ? "text-block-danger" : "text-ink",
            )}
          >
            <Money amount={wallet.balance} />
          </p>
        </div>
        {liability && wallet.balance < 0 ? (
          <span className="shrink-0 rounded-full border-2 border-ink bg-paper/80 px-2 py-0.5 text-[10px] font-bold text-block-danger">
            utang
          </span>
        ) : null}
      </div>

      <div className="relative mt-4 flex items-center justify-between gap-3">
        <span
          aria-hidden
          className="tabular text-[11px] font-bold tracking-[0.2em] text-ink/75 sm:text-xs"
        >
          •••• •••• •••• {cardSuffix || "••••"}
        </span>
        <span className="font-display text-[11px] font-bold tracking-[0.16em] text-ink/75 uppercase">
          HB Wallet
        </span>
      </div>
    </>
  );

  const shellClass = cn(
    "hb-atm-card relative block overflow-hidden rounded-[1.4rem] border-2 border-ink p-5 text-ink shadow-ink",
    !customStyle && WALLET_CARD_GRADIENT[wallet.type],
    href &&
      "transition hover:brightness-[1.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:translate-x-[2px] active:translate-y-[2px] active:shadow-ink-xs",
    wallet.archived && "opacity-70",
    className,
  );

  if (href) {
    return (
      <OfflineAwareLink
        href={href}
        ariaLabel={`Buka detail dompet ${wallet.name}`}
        style={customStyle}
        className={shellClass}
      >
        {face}
      </OfflineAwareLink>
    );
  }

  return (
    <div style={customStyle} className={shellClass}>
      {face}
    </div>
  );
}
