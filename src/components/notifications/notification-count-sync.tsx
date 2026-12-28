"use client";

import { useEffect } from "react";

import { useNotificationCountState } from "@/components/notifications/notification-count-provider";

/** Menyalurkan jumlah notifikasi dari server ke `NotificationCountProvider`. */
export function NotificationCountSync({ count }: { count: number }) {
  const { setCount } = useNotificationCountState();

  useEffect(() => {
    setCount(count);
  }, [count, setCount]);

  return null;
}
