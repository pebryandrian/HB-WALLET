import { describe, expect, it } from "vitest";

import { mergeNotificationPrefsMeta, resolveNotificationPrefs } from "@/lib/notifications/prefs";

/**
 * Preferensi jenis notifikasi adalah preferensi akun (profiles.meta.notifPrefs),
 * berlaku untuk in-app dan push di semua perangkat. Kolom lama per perangkat
 * (budget_enabled/recurring_enabled di push_subscriptions) sudah tidak dipakai.
 */
describe("account notification preferences parity with push", () => {
  it("defaults match legacy devices: budget, recurring, debt, and hiding amounts on, daily off", () => {
    expect(resolveNotificationPrefs(undefined)).toEqual({
      budget: true,
      daily: false,
      recurring: true,
      debt: true,
      hideAmounts: true,
    });
  });

  it("round-trips all prefs through meta without losing siblings", () => {
    const saved = mergeNotificationPrefsMeta(
      { themeChosen: true },
      { budget: false, daily: true, recurring: false, debt: false, hideAmounts: false },
    );
    expect(saved).toEqual({
      themeChosen: true,
      notifPrefs: { budget: false, daily: true, recurring: false, debt: false, hideAmounts: false },
    });
    expect(resolveNotificationPrefs(saved)).toEqual({
      budget: false,
      daily: true,
      recurring: false,
      debt: false,
      hideAmounts: false,
    });
  });
});
