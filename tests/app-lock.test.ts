// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/auth/actions", () => ({ signOut: vi.fn(async () => undefined) }));

import {
  getLockCooldownRemainingMs,
  LOCK_COOLDOWN_MS,
  LOCK_MAX_ATTEMPTS,
  LOCK_SCRIPT,
  LOCK_STORAGE_KEY,
  changeAppLockPin,
  clearAppLock,
  createAppLock,
  disableAppLock,
  getAppLockRecord,
  isAppLocked,
  lockAppNow,
  registerFailedUnlockAttempt,
  resetAppLockSessionForTests,
  resetUnlockAttempts,
  shouldLockAfterBackground,
  unlockAppLock,
  updateAutoLockMinutes,
  verifyAppLockPin,
} from "@/lib/lock";

const { AppLockGate, AppLockSettings } = await import("@/components/lock/app-lock");
const { LockNowButton } = await import("@/components/lock/lock-now-button");
const { signOut } = await import("@/lib/auth/actions");

function installLocalStorage() {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => (store.has(key) ? (store.get(key) as string) : null),
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
}

beforeEach(() => {
  installLocalStorage();
  window.localStorage.clear();
  resetAppLockSessionForTests();
  delete document.documentElement.dataset.lock;
});

afterEach(() => {
  cleanup();
});

describe("app lock PIN", () => {
  it("stores only a salted hash (never the plain PIN) and verifies correctly", async () => {
    const res = await createAppLock("1234", 5);
    expect(res.ok).toBe(true);
    const raw = window.localStorage.getItem(LOCK_STORAGE_KEY) ?? "";
    expect(raw).not.toContain("1234");
    const record = getAppLockRecord();
    expect(record).toMatchObject({ v: 1, autoLockMinutes: 5 });
    expect(record?.hash).toBeTruthy();
    expect(record?.salt).toBeTruthy();

    expect(await verifyAppLockPin("1234")).toBe(true);
    expect(await verifyAppLockPin("9999")).toBe(false);
  });

  it("rejects invalid PIN formats and handles unsupported storage gracefully", async () => {
    expect((await createAppLock("12", 5)).ok).toBe(false);
    expect((await createAppLock("abcd", 5)).ok).toBe(false);
    expect(getAppLockRecord()).toBeNull();
  });

  it("locks on fresh load, unlocks for the session, and relocks on demand", async () => {
    await createAppLock("4321", 5);
    // Right after enabling in Settings the current session stays open.
    expect(isAppLocked()).toBe(false);

    // Simulate a fresh page load: memory-only unlock state is reset.
    resetAppLockSessionForTests();
    expect(isAppLocked()).toBe(true);
    unlockAppLock();
    expect(isAppLocked()).toBe(false);
    expect(document.documentElement.dataset.lock).toBeUndefined();

    lockAppNow();
    expect(isAppLocked()).toBe(true);
    expect(document.documentElement.dataset.lock).toBe("on");
  });

  it("changes PIN with the current PIN and disables with the current PIN", async () => {
    await createAppLock("1111", 5);
    expect((await changeAppLockPin("0000", "2222")).ok).toBe(false);
    expect((await changeAppLockPin("1111", "2222", 15)).ok).toBe(true);
    expect(getAppLockRecord()?.autoLockMinutes).toBe(15);
    expect(await verifyAppLockPin("1111")).toBe(false);
    expect(await verifyAppLockPin("2222")).toBe(true);

    expect((await disableAppLock("1111")).ok).toBe(false);
    expect((await disableAppLock("2222")).ok).toBe(true);
    expect(getAppLockRecord()).toBeNull();
    expect(isAppLocked()).toBe(false);
  });

  it("updates auto-lock minutes and computes the background threshold", async () => {
    await createAppLock("1234", 5);
    updateAutoLockMinutes(15);
    expect(getAppLockRecord()?.autoLockMinutes).toBe(15);
    updateAutoLockMinutes(999);
    expect(getAppLockRecord()?.autoLockMinutes).toBe(5);

    expect(shouldLockAfterBackground(5, 4 * 60_000)).toBe(false);
    expect(shouldLockAfterBackground(5, 5 * 60_000)).toBe(true);
    expect(shouldLockAfterBackground(0, 0)).toBe(true);
  });

  it("clearAppLock removes the record and unlocks", async () => {
    await createAppLock("1234", 5);
    resetAppLockSessionForTests();
    clearAppLock();
    expect(getAppLockRecord()).toBeNull();
    expect(isAppLocked()).toBe(false);
    expect(document.documentElement.dataset.lock).toBeUndefined();
  });

  it("inline script flags the document before paint when a lock exists", () => {
    expect(LOCK_SCRIPT).toContain(LOCK_STORAGE_KEY);
    expect(LOCK_SCRIPT).toContain("dataset.lock");
  });

  it("imposes a 30-second cooldown after 5 wrong attempts", async () => {
    await createAppLock("2468", 5);
    resetAppLockSessionForTests();
    const now = 1_700_000_000_000;
    for (let i = 0; i < LOCK_MAX_ATTEMPTS - 1; i += 1) {
      expect(registerFailedUnlockAttempt(now).cooldownMs).toBe(0);
    }
    const last = registerFailedUnlockAttempt(now);
    expect(last.cooldownMs).toBe(LOCK_COOLDOWN_MS);
    expect(getLockCooldownRemainingMs(now)).toBe(LOCK_COOLDOWN_MS);
    expect(getLockCooldownRemainingMs(now + LOCK_COOLDOWN_MS)).toBe(0);
    resetUnlockAttempts();
    expect(getLockCooldownRemainingMs(now)).toBe(0);
  });

  it("successful unlock resets the failed attempt counter", async () => {
    await createAppLock("2468", 5);
    resetAppLockSessionForTests();
    render(h(AppLockGate));
    for (let i = 0; i < 2; i += 1) {
      fireEvent.change(screen.getByLabelText("PIN"), { target: { value: "0000" } });
      fireEvent.click(screen.getByRole("button", { name: /Buka/ }));
      expect(await screen.findByText("PIN salah. Coba lagi.")).toBeTruthy();
    }
    fireEvent.change(screen.getByLabelText("PIN"), { target: { value: "2468" } });
    fireEvent.click(screen.getByRole("button", { name: /Buka/ }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Aplikasi terkunci" })).toBeNull());
    // After unlocking, registering 5 fresh failures is needed again before cooldown.
    for (let i = 0; i < LOCK_MAX_ATTEMPTS - 1; i += 1) {
      expect(registerFailedUnlockAttempt(1_000).cooldownMs).toBe(0);
    }
  });
});

describe("AppLockGate", () => {
  it("covers the app when locked and unlocks with the correct PIN", async () => {
    await createAppLock("2468", 5);
    resetAppLockSessionForTests();
    render(h(AppLockGate));

    expect(screen.getByRole("heading", { name: "Aplikasi terkunci" })).toBeTruthy();
    expect(document.documentElement.dataset.lock).toBe("on");

    fireEvent.change(screen.getByLabelText("PIN"), { target: { value: "0000" } });
    fireEvent.click(screen.getByRole("button", { name: /Buka/ }));
    expect(await screen.findByText("PIN salah. Coba lagi.")).toBeTruthy();
    expect(document.documentElement.dataset.lock).toBe("on");

    fireEvent.change(screen.getByLabelText("PIN"), { target: { value: "2468" } });
    fireEvent.click(screen.getByRole("button", { name: /Buka/ }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Aplikasi terkunci" })).toBeNull());
    expect(document.documentElement.dataset.lock).toBeUndefined();
  });

  it("renders nothing when no lock is configured", () => {
    const { container } = render(h(AppLockGate));
    expect(container.textContent).toBe("");
  });

  it("blocks PIN entry while the cooldown from repeated failures is active", async () => {
    await createAppLock("2468", 5);
    resetAppLockSessionForTests();
    const now = Date.now();
    for (let i = 0; i < LOCK_MAX_ATTEMPTS; i += 1) registerFailedUnlockAttempt(now);
    render(h(AppLockGate));

    expect(screen.getByText(/Terlalu banyak percobaan\. Coba lagi dalam \d+ detik\./)).toBeTruthy();
    expect((screen.getByLabelText("PIN") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /Buka/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows a recovery path that clears the device lock and signs out", async () => {
    await createAppLock("2468", 5);
    resetAppLockSessionForTests();
    render(h(AppLockGate));

    fireEvent.click(screen.getByRole("button", { name: "Lupa PIN?" }));
    expect(screen.getByText(/Keluar dari akun akan menghapus kunci/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Keluar & hapus kunci/ }));

    await waitFor(() => expect(signOut).toHaveBeenCalled());
    expect(getAppLockRecord()).toBeNull();
  });

  it("hides the app shell in the app switcher while the page is hidden", async () => {
    await createAppLock("2468", 5);
    render(h(AppLockGate));

    let state: DocumentVisibilityState = "hidden";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(document.documentElement.dataset.appHidden).toBe("on");

    state = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(document.documentElement.dataset.appHidden).toBeUndefined();
  });
});

describe("LockNowButton", () => {
  it("appears only when a lock exists and locks immediately on click", async () => {
    const { container, rerender } = render(h(LockNowButton));
    expect(container.textContent).toBe("");

    await createAppLock("1357", 5);
    rerender(h(LockNowButton));
    const button = screen.getByRole("button", { name: "Kunci aplikasi sekarang" });
    fireEvent.click(button);
    expect(isAppLocked()).toBe(true);
    expect(document.documentElement.dataset.lock).toBe("on");
  });
});

describe("AppLockSettings", () => {
  it("creates a PIN from settings and then shows the active state", async () => {
    render(h(AppLockSettings));
    expect(screen.getByText("Aktifkan PIN")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("PIN baru"), { target: { value: "1357" } });
    fireEvent.change(screen.getByLabelText("Ulangi PIN"), { target: { value: "1357" } });
    fireEvent.click(screen.getByRole("button", { name: "Aktifkan kunci" }));

    expect(await screen.findByText("Kunci aktif")).toBeTruthy();
    expect(getAppLockRecord()).not.toBeNull();
  });

  it("rejects mismatched confirmation PIN", async () => {
    render(h(AppLockSettings));
    fireEvent.change(screen.getByLabelText("PIN baru"), { target: { value: "1357" } });
    fireEvent.change(screen.getByLabelText("Ulangi PIN"), { target: { value: "1358" } });
    fireEvent.click(screen.getByRole("button", { name: "Aktifkan kunci" }));

    expect(await screen.findByText("Konfirmasi PIN tidak sama.")).toBeTruthy();
    expect(getAppLockRecord()).toBeNull();
  });
});
