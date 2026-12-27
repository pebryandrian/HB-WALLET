import type { LucideIcon } from "lucide-react";
import { createElement } from "react";
import {
  Banknote,
  Bike,
  Bus,
  Coffee,
  Coins,
  CreditCard,
  Gamepad2,
  Gift,
  GraduationCap,
  HandHeart,
  HeartPulse,
  Landmark,
  Receipt,
  ShoppingBag,
  Smartphone,
  Tag,
  Users,
  Utensils,
  Wallet,
} from "lucide-react";

/** Ikon yang boleh dipakai kategori & dompet. Kunci disimpan di database. */
export const ICON_MAP: Record<string, LucideIcon> = {
  utensils: Utensils,
  coffee: Coffee,
  bike: Bike,
  bus: Bus,
  "shopping-bag": ShoppingBag,
  receipt: Receipt,
  "gamepad-2": Gamepad2,
  "heart-pulse": HeartPulse,
  users: Users,
  "graduation-cap": GraduationCap,
  "hand-heart": HandHeart,
  tag: Tag,
  banknote: Banknote,
  gift: Gift,
  coins: Coins,
  wallet: Wallet,
  landmark: Landmark,
  "credit-card": CreditCard,
  smartphone: Smartphone,
};

export const CATEGORY_ICON_KEYS = Object.keys(ICON_MAP);

export function iconFor(key: string | null | undefined): LucideIcon {
  return (key && ICON_MAP[key]) || Tag;
}

/**
 * Render ikon berdasarkan kunci dari database.
 *
 * Memakai `createElement` (bukan `const Icon = iconFor(...)` lalu `<Icon />`)
 * supaya tidak melanggar aturan React "jangan membuat komponen saat render".
 */
export function renderIcon(
  key: string | null | undefined,
  className?: string,
): React.ReactElement {
  return createElement(iconFor(key), { "aria-hidden": true, className });
}

/** Pilihan ikon yang ditampilkan di form kategori (subset yang relevan). */
export const CATEGORY_ICON_CHOICES = [
  "utensils",
  "coffee",
  "bike",
  "bus",
  "shopping-bag",
  "receipt",
  "gamepad-2",
  "heart-pulse",
  "users",
  "graduation-cap",
  "hand-heart",
  "banknote",
  "gift",
  "coins",
  "tag",
] as const;
