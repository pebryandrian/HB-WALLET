"use client";

import Link from "next/link";
import { forwardRef, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";

import {
  getOnlineServerSnapshot,
  getOnlineSnapshot,
  subscribeOnline,
} from "@/lib/offline/queue";

type OfflineAwareLinkProps = {
  href: string;
  className?: string;
  children: ReactNode;
  ariaLabel?: string;
  ariaCurrent?: "page";
  style?: CSSProperties;
};

/**
 * Tautan internal yang memakai navigasi penuh (`<a>`) saat perangkat offline.
 *
 * Navigasi client-side Next.js membutuhkan payload RSC yang tidak di-cache
 * service worker; dengan `<a>` biasa, permintaan halaman dikirim sebagai
 * navigasi dokumen sehingga service worker bisa menyajikan salinan HTML yang
 * tersimpan di cache.
 */
export const OfflineAwareLink = forwardRef<HTMLAnchorElement, OfflineAwareLinkProps>(
  function OfflineAwareLink({ href, className, children, ariaLabel, ariaCurrent, style }, ref) {
    const online = useSyncExternalStore(subscribeOnline, getOnlineSnapshot, getOnlineServerSnapshot);

    if (!online) {
      return (
        <a
          ref={ref}
          href={href}
          className={className}
          aria-label={ariaLabel}
          aria-current={ariaCurrent}
          style={style}
        >
          {children}
        </a>
      );
    }

    return (
      <Link
        ref={ref}
        href={href}
        className={className}
        aria-label={ariaLabel}
        aria-current={ariaCurrent}
        style={style}
      >
        {children}
      </Link>
    );
  },
);
