"use client";

import { Plus } from "lucide-react";
import Link from "next/link";

/** Tombol tambah transaksi mengambang — target #1 aplikasi ini. */
export function QuickAddFab({ href = "/transaksi/baru" }: { href?: string }) {
  return (
    <div className="hb-fab-enter pb-safe pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+max(env(safe-area-inset-bottom),0px))] z-40 mx-auto flex w-fit items-center justify-center">
      <Link
        href={href}
        aria-label="Catat transaksi baru"
        className="pointer-events-auto"
      >
        <span className="hb-lift hb-press-strong mb-2 flex size-14 items-center justify-center rounded-full border-2 border-ink bg-accent text-ink shadow-ink">
          <span className="hb-fab-plus flex" aria-hidden>
            <Plus className="size-7 stroke-[2.8]" />
          </span>
        </span>
      </Link>
    </div>
  );
}
