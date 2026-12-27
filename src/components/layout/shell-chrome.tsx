"use client";

import { usePathname } from "next/navigation";

import { BottomNav } from "@/components/layout/bottom-nav";
import { QuickAddFab } from "@/components/layout/quick-add-fab";

/** Floating FAB and bottom navigation, hidden on full-screen form routes. */
export function ShellChrome() {
  const pathname = usePathname();
  const isForm = pathname.startsWith("/transaksi/baru") || pathname.startsWith("/onboarding");

  if (isForm) return null;

  return (
    <>
      <QuickAddFab />
      <BottomNav />
    </>
  );
}
