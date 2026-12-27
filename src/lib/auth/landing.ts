import { redirect } from "next/navigation";

/** Tujuan setelah login/daftar, berdasarkan status onboarding. */
export function resolveLanding({ onboarded }: { onboarded: boolean }): string {
  return onboarded ? "/dashboard" : "/onboarding";
}

/** Tujuan setelah login, dengan parameter `?next=` opsional dari proxy. */
export function landingWithNext({ onboarded, next }: { onboarded: boolean; next?: string | null }): string {
  if (!onboarded) return "/onboarding";
  if (next && next.startsWith("/") && !next.startsWith("//")) return next;
  return "/dashboard";
}

export function requireOnboarded(isOnboarded: boolean) {
  if (!isOnboarded) redirect("/onboarding");
}

export function requireAuthLanding() {
  return redirect("/masuk");
}
