// @vitest-environment jsdom
import { createElement as h, forwardRef, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { statsWindow, type StatsPeriod } from "@/lib/finance/range";
import type { AnalyticsPageData } from "@/lib/data/analytics";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

// Render Framer Motion primitives as plain elements: this test covers the
// navigation state/accessibility contract, not the animation itself.
vi.mock("framer-motion", () => {
  const MOTION_PROPS = new Set([
    "initial",
    "animate",
    "exit",
    "variants",
    "custom",
    "transition",
    "whileTap",
    "whileHover",
    "layout",
  ]);
  const clean = (props: Record<string, unknown>) => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(props)) {
      if (!MOTION_PROPS.has(key)) out[key] = value;
    }
    return out;
  };
  const motion = new Proxy(
    {},
    {
      get(_target, tag: string) {
        const Component = forwardRef<HTMLElement, Record<string, unknown>>((props, ref) =>
          h(tag, { ...clean(props), ref }),
        );
        Component.displayName = `MotionMock(${tag})`;
        return Component;
      },
    },
  );
  return {
    motion,
    AnimatePresence: ({ children }: { children: ReactNode }) => h("div", null, children),
    MotionConfig: ({ children }: { children: ReactNode }) => children,
  };
});

const { AnalyticsView } = await import("@/components/analytics/analytics-view");

function dataFor(period: StatsPeriod, anchorISO: string): AnalyticsPageData {
  return {
    window: statsWindow(period, anchorISO, 1),
    monthStartDay: 1,
    summary: { income: 0, expense: 0, net: 0, count: 0, average: 0, largest: 0 },
    previousSummary: { income: 0, expense: 0, net: 0, count: 0, average: 0, largest: 0 },
    comparison: { incomeDelta: 0, expenseDelta: 0, incomeChangePct: null, expenseChangePct: null },
    series: [],
    expenseBreakdown: [],
    incomeBreakdown: [],
    categories: [],
  };
}

function renderView(period: StatsPeriod, anchorISO: string) {
  return render(
    h(AnalyticsView, { data: dataFor(period, anchorISO), period, anchorISO }),
  );
}

const liveLabel = (text = "Oktober 2026") =>
  screen.getByText(text, { selector: "p[aria-live]" });
const visibleLabel = (text: string) =>
  screen.getByText(text, { selector: "p:not([aria-live])" });
const prevButton = () => screen.getByRole("button", { name: "Periode sebelumnya" });
const nextButton = () => screen.getByRole("button", { name: "Periode berikutnya" });

describe("AnalyticsView period navigation", () => {
  beforeEach(() => {
    push.mockClear();
  });
  afterEach(() => {
    cleanup();
  });

  it("shows the current window and a polite live region", () => {
    renderView("monthly", "2026-10-15");
    expect(liveLabel()).toBeTruthy();
    expect(liveLabel().getAttribute("aria-live")).toBe("polite");
    expect(nextButton().getAttribute("aria-busy")).toBeNull();
  });

  it("moves optimistically to the next month on arrow click and calls router.push", () => {
    renderView("monthly", "2026-10-15");
    fireEvent.click(nextButton());

    expect(push).toHaveBeenCalledWith("/laporan?period=monthly&anchor=2026-11-01");
    // Label and busy state update before the server data arrives.
    expect(visibleLabel("November 2026")).toBeTruthy();
    expect(liveLabel("November 2026")).toBeTruthy();
    expect(nextButton().getAttribute("aria-busy")).toBe("true");
    expect(prevButton().getAttribute("aria-busy")).toBeNull();
  });

  it("moves to the previous month too", () => {
    renderView("monthly", "2026-10-15");
    fireEvent.click(prevButton());

    expect(push).toHaveBeenCalledWith("/laporan?period=monthly&anchor=2026-09-01");
    expect(visibleLabel("September 2026")).toBeTruthy();
    expect(liveLabel("September 2026")).toBeTruthy();
    expect(prevButton().getAttribute("aria-busy")).toBe("true");
  });

  it("clears the pending state once the server renders the requested window", () => {
    const { rerender } = renderView("monthly", "2026-10-15");
    fireEvent.click(nextButton());

    rerender(
      h(AnalyticsView, {
        data: dataFor("monthly", "2026-11-01"),
        period: "monthly",
        anchorISO: "2026-11-01",
      }),
    );

    expect(visibleLabel("November 2026")).toBeTruthy();
    expect(liveLabel("November 2026")).toBeTruthy();
    expect(nextButton().getAttribute("aria-busy")).toBeNull();
  });

  it("keeps the newest target while an earlier queued click commits", () => {
    const { rerender } = renderView("monthly", "2026-10-15");
    fireEvent.click(nextButton()); // -> November
    fireEvent.click(nextButton()); // -> December (queued behind November)

    expect(push).toHaveBeenNthCalledWith(1, "/laporan?period=monthly&anchor=2026-11-01");
    expect(push).toHaveBeenNthCalledWith(2, "/laporan?period=monthly&anchor=2026-12-01");
    expect(visibleLabel("Desember 2026")).toBeTruthy();
    expect(liveLabel("Desember 2026")).toBeTruthy();

    // Server commits the intermediate (November) window.
    rerender(
      h(AnalyticsView, {
        data: dataFor("monthly", "2026-11-01"),
        period: "monthly",
        anchorISO: "2026-11-01",
      }),
    );
    expect(visibleLabel("Desember 2026")).toBeTruthy();
    expect(liveLabel("Desember 2026")).toBeTruthy();
    expect(nextButton().getAttribute("aria-busy")).toBe("true");

    // Server commits the newest (December) window.
    rerender(
      h(AnalyticsView, {
        data: dataFor("monthly", "2026-12-01"),
        period: "monthly",
        anchorISO: "2026-12-01",
      }),
    );
    expect(visibleLabel("Desember 2026")).toBeTruthy();
    expect(liveLabel("Desember 2026")).toBeTruthy();
    expect(nextButton().getAttribute("aria-busy")).toBeNull();
  });

  it("drops the pending label when the same window is re-rendered (Back while in flight)", () => {
    const { rerender } = renderView("monthly", "2026-10-15");
    fireEvent.click(nextButton());
    expect(visibleLabel("November 2026")).toBeTruthy();

    // Fresh server payload for the window that is still on screen → the pending
    // click is no longer what the server shows, so the UI must agree with it.
    rerender(
      h(AnalyticsView, {
        data: dataFor("monthly", "2026-10-15"),
        period: "monthly",
        anchorISO: "2026-10-15",
      }),
    );

    expect(visibleLabel("Oktober 2026")).toBeTruthy();
    expect(liveLabel("Oktober 2026")).toBeTruthy();
    expect(nextButton().getAttribute("aria-busy")).toBeNull();
  });

  it("snaps back to the server window when navigation goes elsewhere (browser Back)", () => {
    const { rerender } = renderView("monthly", "2026-10-15");
    fireEvent.click(nextButton());

    rerender(
      h(AnalyticsView, {
        data: dataFor("monthly", "2026-08-01"),
        period: "monthly",
        anchorISO: "2026-08-01",
      }),
    );

    expect(visibleLabel("Agustus 2026")).toBeTruthy();
    expect(liveLabel("Agustus 2026")).toBeTruthy();
    expect(nextButton().getAttribute("aria-busy")).toBeNull();
  });
});
