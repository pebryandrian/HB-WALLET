// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const saveTheme = vi.fn();

vi.mock("@/lib/profile/actions", () => ({
  saveTheme: (...args: unknown[]) => saveTheme(...args),
}));

const { ThemeProvider } = await import("@/components/theme/theme-provider");
const { ThemeQuickToggle } = await import("@/components/theme/theme-quick-toggle");
const theme = await import("@/lib/theme");

/** Node 26's jsdom has no localStorage; provide a tiny in-memory one. */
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

function applyDocumentTheme(value: "light" | "dark") {
  document.documentElement.dataset.theme = value;
  document.documentElement.style.colorScheme = value;
  window.localStorage.setItem(theme.THEME_STORAGE_KEY, value);
}

describe("ThemeQuickToggle", () => {
  beforeEach(() => {
    installLocalStorage();
    saveTheme.mockReset();
    saveTheme.mockResolvedValue({ ok: true });
    window.localStorage.clear();
    document.cookie = "hb-theme=; max-age=0; path=/";
    applyDocumentTheme("light");
  });

  afterEach(() => {
    cleanup();
  });

  it("offers the opposite theme and applies it immediately", async () => {
    render(h(ThemeProvider, null, h(ThemeQuickToggle)));

    const button = screen.getByRole("button", { name: "Ganti ke mode gelap" });
    fireEvent.click(button);

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem(theme.THEME_STORAGE_KEY)).toBe("dark");
    expect(document.cookie).toContain("hb-theme=dark");
    // Persisted to the profile in the background.
    expect(saveTheme).toHaveBeenCalledWith("dark");

    // After applying, the button now offers the way back.
    const back = await screen.findByRole("button", { name: "Ganti ke mode terang" });
    fireEvent.click(back);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(saveTheme).toHaveBeenLastCalledWith("light");
  });

  it("still switches locally when saving to the profile fails (offline)", async () => {
    saveTheme.mockRejectedValue(new Error("offline"));
    render(h(ThemeProvider, null, h(ThemeQuickToggle)));

    fireEvent.click(screen.getByRole("button", { name: "Ganti ke mode gelap" }));

    expect(document.documentElement.dataset.theme).toBe("dark");
    // The pending marker keeps the device choice from being overwritten by the old profile theme.
    expect(window.localStorage.getItem(theme.THEME_PENDING_KEY)).toBe("dark");
  });
});
