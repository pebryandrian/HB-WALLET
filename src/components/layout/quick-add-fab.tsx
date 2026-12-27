"use client";

import { motion } from "framer-motion";
import { Plus } from "lucide-react";
import Link from "next/link";

import { POP_SPRING } from "@/lib/motion";

/** Tombol tambah transaksi mengambang — target #1 aplikasi ini. */
export function QuickAddFab({ href = "/transaksi/baru" }: { href?: string }) {
  return (
    <motion.div
      initial={{ scale: 0, opacity: 0, y: 20 }}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      transition={{ ...POP_SPRING, delay: 0.15 }}
      className="pb-safe pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+max(env(safe-area-inset-bottom),0px))] z-40 mx-auto flex w-fit items-center justify-center"
    >
      <Link
        href={href}
        aria-label="Catat transaksi baru"
        className="pointer-events-auto"
      >
        <motion.span
          whileHover={{ scale: 1.07 }}
          whileTap={{ scale: 0.9, x: 3, y: 3 }}
          transition={POP_SPRING}
          className="mb-2 flex size-14 items-center justify-center rounded-full border-2 border-ink bg-accent text-ink shadow-ink"
        >
          <motion.span
            animate={{ rotate: [0, 90, 0] }}
            transition={{ duration: 0.5, delay: 0.6, ease: "easeInOut" }}
            className="flex"
            aria-hidden
          >
            <Plus className="size-7 stroke-[2.8]" />
          </motion.span>
        </motion.span>
      </Link>
    </motion.div>
  );
}
