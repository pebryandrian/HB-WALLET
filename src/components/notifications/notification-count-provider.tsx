"use client";

import { createContext, useCallback, useContext, useState } from "react";
import type { ReactNode } from "react";

/**
 * Jumlah notifikasi belum dibaca dari server (layout `(app)`), dipakai lonceng
 * di header. Mulai dari 0 supaya halaman tidak menunggu query; nilai asli
 * diisi oleh `NotificationCountSync` dan diperbarui lewat `router.refresh()`
 * setelah aksi baca/hapus.
 */
type NotificationCountContextValue = {
  count: number;
  setCount: (count: number) => void;
};

const NotificationCountContext = createContext<NotificationCountContextValue | null>(null);

export function NotificationCountProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const update = useCallback((next: number) => setCount(next), []);
  return (
    <NotificationCountContext.Provider value={{ count, setCount: update }}>
      {children}
    </NotificationCountContext.Provider>
  );
}

export function useNotificationCountState(): NotificationCountContextValue {
  const ctx = useContext(NotificationCountContext);
  if (ctx) return ctx;
  return { count: 0, setCount: () => undefined };
}

export function useNotificationCount(): number {
  return useContext(NotificationCountContext)?.count ?? 0;
}
