import { beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "11111111-1111-4111-8111-111111111111";

const state = vi.hoisted(() => ({ current: null as null | { userId: string | null; supabase: unknown; updateUser?: (input: unknown) => Promise<{ error: { message: string } | null }> } }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import {
  changePassword,
  saveNotificationPrefs,
  saveTheme,
  updateProfile,
} from "@/lib/profile/actions";
import { isAppTheme, resolveChosenTheme } from "@/lib/theme";

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

function setup(tables: Record<string, Row[]> = { profiles: [{ id: USER_ID, full_name: "Hasna", theme: "dark", month_start_day: 1 }] }) {
  const fake = createFakeSupabase(tables);
  const updateUser = state.current?.updateUser;
  const supabase = {
    ...(fake.supabase as object),
    auth: { updateUser: updateUser ?? (async () => ({ error: null })) },
  };
  state.current = { userId: USER_ID, supabase };
  return { fake, setUpdateUser: (fn: (input: unknown) => Promise<{ error: { message: string } | null }>) => { (state.current as { updateUser?: typeof fn }).updateUser = fn; (supabase.auth as { updateUser: typeof fn }).updateUser = fn; } };
}

beforeEach(() => {
  state.current = null;
});

describe("updateProfile", () => {
  it("updates name and payday for the session user", async () => {
    const { fake } = setup();
    const res = await updateProfile(undefined, form({ full_name: "Pebry", month_start_day: "25" }));
    expect(res?.ok).toBe(true);
    expect(fake.tables.profiles[0]).toMatchObject({ full_name: "Pebry", month_start_day: 25 });
  });

  it("validates input", async () => {
    setup();
    const res = await updateProfile(undefined, form({ full_name: "A", month_start_day: "31" }));
    expect(res?.fields).toMatchObject({ full_name: expect.any(String), month_start_day: expect.any(String) });
  });

  it("requires a session", async () => {
    const { fake } = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await updateProfile(undefined, form({ full_name: "Pebry", month_start_day: "1" })))?.message).toMatch(/sesi habis/i);
    expect((await changePassword(undefined, form({ password: "rahasia1", confirm: "rahasia1" })))?.message).toMatch(/sesi habis/i);
  });
});

describe("changePassword", () => {
  it("validates password strength and confirmation match", async () => {
    setup();
    const weak = await changePassword(undefined, form({ password: "abc", confirm: "abc" }));
    expect(weak?.fields?.password).toEqual(expect.any(String));
    const mismatch = await changePassword(undefined, form({ password: "rahasia1", confirm: "rahasia2" }));
    expect(mismatch?.fields?.confirm).toMatch(/tidak sama/i);
  });

  it("updates the password on success", async () => {
    const { setUpdateUser } = setup();
    let received: unknown = null;
    setUpdateUser(async (input) => {
      received = input;
      return { error: null };
    });
    const res = await changePassword(undefined, form({ password: "rahasia1", confirm: "rahasia1" }));
    expect(res?.ok).toBe(true);
    expect(received).toEqual({ password: "rahasia1" });
  });

  it("maps auth errors to safe messages", async () => {
    const { setUpdateUser } = setup();
    setUpdateUser(async () => ({ error: { message: "New password should be different from the old password." } }));
    const same = await changePassword(undefined, form({ password: "rahasia1", confirm: "rahasia1" }));
    expect(same?.message).toMatch(/berbeda dari password lama/i);

    setUpdateUser(async () => ({ error: { message: "Database error saving new user at char 99" } }));
    const generic = await changePassword(undefined, form({ password: "rahasia1", confirm: "rahasia1" }));
    expect(generic?.message).toBe("Gagal mengubah password. Minta tautan reset baru lalu coba lagi.");
    expect(generic?.message).not.toContain("Database");
  });
});

describe("theme preference", () => {
  it("saves theme and marks it as an explicit choice while keeping other meta", async () => {
    const { fake } = setup({
      profiles: [{ id: USER_ID, full_name: "Hasna", theme: "dark", month_start_day: 1, meta: { timezone: "Asia/Jakarta" } }],
    });
    const res = await saveTheme("dark");
    expect(res?.ok).toBe(true);
    expect(fake.tables.profiles[0]).toMatchObject({
      theme: "dark",
      meta: { timezone: "Asia/Jakarta", themeChosen: true },
    });
  });

  it("rejects an unknown theme", async () => {
    setup();
    // @ts-expect-error — nilai runtime di luar union AppTheme
    const res = await saveTheme("sepia");
    expect(res?.ok).toBe(false);
    expect(res?.message).toMatch(/tidak valid/i);
  });

  it("requires a session", async () => {
    const { fake } = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await saveTheme("light"))?.message).toMatch(/sesi habis/i);
  });

  it("treats legacy rows as not chosen so existing users stay on light", () => {
    expect(resolveChosenTheme("dark", null)).toBeNull();
    expect(resolveChosenTheme("dark", {})).toBeNull();
    expect(resolveChosenTheme("dark", { themeChosen: false })).toBeNull();
    expect(resolveChosenTheme("dark", { themeChosen: true })).toBe("dark");
    expect(resolveChosenTheme("light", { themeChosen: true })).toBe("light");
    expect(resolveChosenTheme("sepia", { themeChosen: true })).toBeNull();
  });

  it("validates stored values", () => {
    expect(isAppTheme("light")).toBe(true);
    expect(isAppTheme("dark")).toBe(true);
    expect(isAppTheme("system")).toBe(false);
    expect(isAppTheme(null)).toBe(false);
  });
});

describe("saveNotificationPrefs", () => {
  it("merges the prefs into meta without dropping other keys", async () => {
    const { fake } = setup({
      profiles: [
        {
          id: USER_ID,
          full_name: "Hasna",
          theme: "dark",
          month_start_day: 1,
          meta: { themeChosen: true, timezone: "Asia/Jakarta" },
        },
      ],
    });
    const res = await saveNotificationPrefs({ daily: true });
    expect(res?.ok).toBe(true);
    expect(fake.tables.profiles[0].meta).toEqual({
      themeChosen: true,
      timezone: "Asia/Jakarta",
      notifPrefs: { budget: true, daily: true, recurring: true, debt: true, hideAmounts: true },
    });
  });

  it("starts from the defaults for legacy profiles and keeps the other prefs", async () => {
    const { fake } = setup({
      profiles: [{ id: USER_ID, full_name: "Hasna", theme: "dark", month_start_day: 1 }],
    });
    await saveNotificationPrefs({ budget: false });
    expect(fake.tables.profiles[0].meta).toEqual({
      notifPrefs: { budget: false, daily: false, recurring: true, debt: true, hideAmounts: true },
    });
    await saveNotificationPrefs({ daily: true });
    expect(fake.tables.profiles[0].meta).toEqual({
      notifPrefs: { budget: false, daily: true, recurring: true, debt: true, hideAmounts: true },
    });
    await saveNotificationPrefs({ recurring: false });
    expect(fake.tables.profiles[0].meta).toEqual({
      notifPrefs: { budget: false, daily: true, recurring: false, debt: true, hideAmounts: true },
    });
    await saveNotificationPrefs({ debt: false });
    expect(fake.tables.profiles[0].meta).toEqual({
      notifPrefs: { budget: false, daily: true, recurring: false, debt: false, hideAmounts: true },
    });
    await saveNotificationPrefs({ hideAmounts: false });
    expect(fake.tables.profiles[0].meta).toEqual({
      notifPrefs: { budget: false, daily: true, recurring: false, debt: false, hideAmounts: false },
    });
  });

  it("requires a session", async () => {
    const { fake } = setup();
    state.current = { userId: null, supabase: fake.supabase };
    expect((await saveNotificationPrefs({ daily: true }))?.message).toMatch(/sesi habis/i);
  });
});
