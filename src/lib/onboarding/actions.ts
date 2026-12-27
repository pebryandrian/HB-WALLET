"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/session";

/**
 * Marks onboarding complete for the signed-in user.
 * Uses the shared session helper so the user is verified at request time.
 */
export async function completeOnboarding(): Promise<void> {
  const { supabase, user } = await getCurrentUser();

  if (!user) redirect("/masuk");

  const { error } = await supabase
    .from("profiles")
    .update({ onboarded_at: new Date().toISOString() })
    .eq("id", user.id);

  if (error) {
    // Keep the user on the wizard; a retry is safe because the update is idempotent.
    redirect("/onboarding?error=1");
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}
