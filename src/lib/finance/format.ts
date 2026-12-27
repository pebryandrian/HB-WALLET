const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

/** Rp1.250.000; negative values use a typographic minus: −Rp150.000 */
export function formatRupiah(amount: number): string {
  const rounded = Math.round(amount);
  if (rounded < 0) return `−${formatRupiah(Math.abs(rounded))}`;
  return rupiah.format(rounded).replace(/\u00a0/g, " ").replace(/^Rp\s+/, "Rp");
}

/** +Rp 1.250.000 / −Rp 1.250.000 (pakai tanda minus tipografis) */
export function formatSignedRupiah(
  amount: number,
  kind: "income" | "expense" | "neutral" = "neutral",
): string {
  const base = formatRupiah(Math.abs(amount));
  if (kind === "income") return `+${base}`;
  if (kind === "expense") return `−${base}`;
  return amount < 0 ? `−${base}` : base;
}

/** 1.2 juta / 250 ribu — untuk label kartu yang sempit */
export function formatCompactRupiah(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "−" : "";
  if (abs >= 1_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace(".0", "").replace(".", ",")} M`;
  if (abs >= 1_000_000) return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace(".0", "").replace(".", ",")} jt`;
  if (abs >= 1_000) return `${sign}Rp ${Math.round(abs / 1_000)} rb`;
  return formatRupiah(amount);
}

const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });
const shortFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" });
const weekdayFmt = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long" });

export function formatDate(d: Date | string): string {
  return dateFmt.format(typeof d === "string" ? new Date(d) : d);
}

export function formatShortDate(d: Date | string): string {
  return shortFmt.format(typeof d === "string" ? new Date(d) : d);
}

export function formatLongDate(d: Date | string): string {
  return weekdayFmt.format(typeof d === "string" ? new Date(d) : d);
}

/** "Hari ini", "Kemarin", atau tanggal pendek */
export function formatRelativeDate(d: Date | string, now: Date = new Date()): string {
  const target = typeof d === "string" ? new Date(`${d.slice(0, 10)}T00:00:00`) : d;
  const a = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((b.getTime() - a.getTime()) / 86_400_000);
  if (diff === 0) return "Hari ini";
  if (diff === 1) return "Kemarin";
  if (diff === 2) return "2 hari lalu";
  return formatShortDate(target);
}

/** "Rp 12.500" untuk tombol nominal cepat, tanpa 'Rp' kalau diminta */
export function formatNumber(amount: number): string {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(amount);
}
