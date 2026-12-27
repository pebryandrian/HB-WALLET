import type { LucideIcon } from "lucide-react";
import { createElement } from "react";
import {
  Banknote,
  Bike,
  BookOpen,
  Briefcase,
  Bus,
  Car,
  Clapperboard,
  Coffee,
  Coins,
  CreditCard,
  Dumbbell,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  HandHeart,
  HeartPulse,
  House,
  Landmark,
  Music,
  PawPrint,
  PiggyBank,
  Pill,
  Plane,
  Receipt,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Tag,
  Users,
  Utensils,
  Wallet,
  Wifi,
  Zap,
  Baby,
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
  house: House,
  car: Car,
  fuel: Fuel,
  plane: Plane,
  "shopping-cart": ShoppingCart,
  shirt: Shirt,
  zap: Zap,
  wifi: Wifi,
  clapperboard: Clapperboard,
  music: Music,
  dumbbell: Dumbbell,
  pill: Pill,
  baby: Baby,
  "book-open": BookOpen,
  "piggy-bank": PiggyBank,
  briefcase: Briefcase,
  "paw-print": PawPrint,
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

/**
 * Pilihan ikon yang ditampilkan di form kategori. Dikelompokkan sesuai urutan
 * tampil: makan, transportasi, belanja, tagihan, hiburan, kesehatan, keluarga,
 * pendidikan, donasi, lalu pemasukan/tabungan.
 */
export const CATEGORY_ICON_CHOICES = [
  "utensils",
  "coffee",
  "bike",
  "bus",
  "car",
  "fuel",
  "plane",
  "shopping-bag",
  "shopping-cart",
  "shirt",
  "receipt",
  "zap",
  "wifi",
  "gamepad-2",
  "clapperboard",
  "music",
  "heart-pulse",
  "pill",
  "dumbbell",
  "users",
  "baby",
  "paw-print",
  "graduation-cap",
  "book-open",
  "hand-heart",
  "house",
  "banknote",
  "briefcase",
  "piggy-bank",
  "coins",
  "gift",
  "tag",
] as const;

/** Nama Indonesia untuk tiap pilihan ikon (label aksesibilitas & tooltip). */
export const CATEGORY_ICON_LABEL: Record<(typeof CATEGORY_ICON_CHOICES)[number], string> = {
  utensils: "Makan",
  coffee: "Kopi",
  bike: "Sepeda motor",
  bus: "Bus",
  car: "Mobil",
  fuel: "Bensin",
  plane: "Pesawat",
  "shopping-bag": "Belanja",
  "shopping-cart": "Keranjang",
  shirt: "Pakaian",
  receipt: "Tagihan",
  zap: "Listrik",
  wifi: "Internet",
  "gamepad-2": "Game",
  clapperboard: "Nonton",
  music: "Musik",
  "heart-pulse": "Kesehatan",
  pill: "Obat",
  dumbbell: "Olahraga",
  users: "Keluarga",
  baby: "Anak",
  "graduation-cap": "Pendidikan",
  "book-open": "Buku",
  "hand-heart": "Donasi",
  house: "Rumah",
  banknote: "Gaji",
  briefcase: "Pekerjaan",
  "piggy-bank": "Tabungan",
  "paw-print": "Hewan peliharaan",
  coins: "Pendapatan",
  gift: "Hadiah",
  tag: "Lainnya",
};
