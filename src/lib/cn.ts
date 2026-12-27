type ClassValue = string | false | null | undefined;

/** Gabung className tanpa dependensi. */
export function cn(...values: ClassValue[]): string {
  return values.filter(Boolean).join(" ");
}
