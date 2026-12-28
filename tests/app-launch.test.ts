// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    const { src, alt, width, height, sizes, loading, fetchPriority, style, className } = props;
    return h("img", { src, alt, width, height, sizes, loading, fetchPriority, style, className });
  },
}));

/** Node 26's jsdom has no sessionStorage; provide a tiny in-memory one. */
function installSessionStorage() {
  const store = new Map<string, string>();
  Object.defineProperty(window, "sessionStorage", {
    configurable: true,
    value: {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key: string) => (store.has(key) ? (store.get(key) as string) : null),
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      removeItem: (key: string) => void store.delete(key),
      setItem: (key: string, value: string) => void store.set(key, String(value)),
    },
  });
  return store;
}

const { AppLaunch } = await import("@/components/launch/app-launch");
const {
  LAUNCH_LOCK_CLASS,
  LAUNCH_SCRIPT,
  LAUNCH_SKIP_CLASS,
  LAUNCH_SKIP_KEY,
  LAUNCH_SKIP_WINDOW_MS,
  LAUNCH_TIMING,
  skipNextLaunch,
} = await import("@/lib/launch");

const root = () => document.documentElement;

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

let storage: Map<string, string>;

beforeEach(() => {
  vi.useFakeTimers();
  root().className = "";
  storage = installSessionStorage();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  root().className = "";
});

describe("AppLaunch", () => {
  it("shows the logo splash immediately and locks page scroll", async () => {
    const { container } = render(h(AppLaunch));
    await flushMicrotasks();

    const overlay = container.querySelector("[data-app-launch]");
    expect(overlay).toBeTruthy();
    expect(overlay?.getAttribute("data-phase")).toBe("splash");
    // Decorative: the app content behind stays readable for screen readers.
    expect(overlay?.getAttribute("aria-hidden")).toBe("true");
    expect(overlay?.querySelector("img")?.getAttribute("src")).toBe("/logo.png");
    expect(overlay?.querySelector("img")?.getAttribute("loading")).toBe("eager");
    expect(root().classList.contains(LAUNCH_LOCK_CLASS)).toBe(true);
  });

  it("reveals with a growing circle after the minimum time, then unmounts", async () => {
    const { container } = render(h(AppLaunch));
    await flushMicrotasks();

    const ring = () => container.querySelector<HTMLElement>("[data-launch-ring]");
    const content = () => container.querySelector<HTMLElement>("[data-launch-content]");
    expect(ring()?.style.transition).toBe("");
    expect(content()?.style.opacity).toBe("1");

    // Still on the splash before the minimum display time.
    await advance(LAUNCH_TIMING.minVisibleMs - 50);
    expect(container.querySelector("[data-app-launch]")?.getAttribute("data-phase")).toBe("splash");

    await advance(60);
    expect(container.querySelector("[data-app-launch]")?.getAttribute("data-phase")).toBe("reveal");
    // Ring expands past the viewport diagonal to uncover every corner; logo fades out.
    const expected = Math.ceil(Math.hypot(window.innerWidth, window.innerHeight)) + 32;
    expect(ring()?.style.width).toBe(`${expected}px`);
    expect(ring()?.style.height).toBe(`${expected}px`);
    expect(ring()?.style.transition).toContain(`width ${LAUNCH_TIMING.revealMs}ms`);
    expect(content()?.style.opacity).toBe("0");

    await advance(LAUNCH_TIMING.revealMs + LAUNCH_TIMING.settleMs + 20);
    expect(container.querySelector("[data-app-launch]")).toBeNull();
    expect(root().classList.contains(LAUNCH_LOCK_CLASS)).toBe(false);
  });

  it("is skipped entirely after a quick reload marked by the head script", async () => {
    root().classList.add(LAUNCH_SKIP_CLASS);
    const { container } = render(h(AppLaunch));
    await flushMicrotasks();
    await advance(1);

    expect(container.querySelector("[data-app-launch]")).toBeNull();
    expect(root().classList.contains(LAUNCH_LOCK_CLASS)).toBe(false);
  });

  it("never stays stuck when the document never finishes loading", async () => {
    const readyState = vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
    const { container } = render(h(AppLaunch));
    await flushMicrotasks();

    await advance(LAUNCH_TIMING.maxWaitMs + 10);
    expect(container.querySelector("[data-app-launch]")?.getAttribute("data-phase")).toBe("reveal");
    readyState.mockRestore();
  });

  it("head script skips only a reload within the skip window", () => {
    vi.useRealTimers();
    vi.setSystemTime(new Date("2026-12-28T10:00:00Z"));
    root().className = "";

    // First launch: records the time, keeps the splash visible.
    window.eval(LAUNCH_SCRIPT);
    expect(root().classList.contains(LAUNCH_SKIP_CLASS)).toBe(false);
    expect(storage.get(LAUNCH_SKIP_KEY)).toBe(String(new Date("2026-12-28T10:00:00Z").getTime()));

    // Reload a few seconds later: skipped.
    vi.setSystemTime(new Date("2026-12-28T10:00:05Z"));
    window.eval(LAUNCH_SCRIPT);
    expect(root().classList.contains(LAUNCH_SKIP_CLASS)).toBe(true);

    // Later launch (outside the window): shown again.
    root().className = "";
    vi.setSystemTime(new Date(new Date("2026-12-28T10:00:05Z").getTime() + LAUNCH_SKIP_WINDOW_MS + 1));
    window.eval(LAUNCH_SCRIPT);
    expect(root().classList.contains(LAUNCH_SKIP_CLASS)).toBe(false);
  });

  it("skips exactly one upcoming load after an OAuth redirect marker", () => {
    vi.useRealTimers();
    vi.setSystemTime(new Date("2026-12-28T10:00:00Z"));
    root().className = "";
    storage.clear();

    window.eval(LAUNCH_SCRIPT);
    expect(root().classList.contains(LAUNCH_SKIP_CLASS)).toBe(false);

    // Redirect balik OAuth native: minta muat berikutnya tanpa splash.
    skipNextLaunch();
    root().className = "";
    vi.setSystemTime(new Date("2026-12-28T10:00:30Z")); // outside the 10s window
    window.eval(LAUNCH_SCRIPT);
    expect(root().classList.contains(LAUNCH_SKIP_CLASS)).toBe(true);
    // Marker is single-use: the load after that shows the splash again.
    root().className = "";
    vi.setSystemTime(new Date("2026-12-28T10:00:45Z"));
    window.eval(LAUNCH_SCRIPT);
    expect(root().classList.contains(LAUNCH_SKIP_CLASS)).toBe(false);
  });
});
