"use client";

import { createContext, useContext } from "react";
import type { ReactNode } from "react";

/**
 * Jumlah notifikasi belum dibaca dari server (layout `(app)`), dipakai lonceng
 * di header. Nilai diperbarui lewat `router.refresh()` setelah aksi baca/hapus.
 */
const NotificationCountContext = createContext<number>(0);

export function NotificationCountProvider({
  count,
  children,
}: {
  count: number;
  children: ReactNode;
}) {
  return <NotificationCountContext.Provider value={count}>{children}</NotificationCountContext.Provider>;
}

export function useNotificationCount(): number {
  return useContext(NotificationCountContext);
}
