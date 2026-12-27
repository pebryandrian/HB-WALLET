// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    const { src, alt, width, height, sizes, loading, style, className } = props;
    return h("img", { src, alt, width, height, sizes, loading, style, className });
  },
}));

const { Brand } = await import("@/components/layout/brand");

describe("Brand", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the single combined logo image and an accessible 'HB Wallet' name", () => {
    const { container } = render(h(Brand, { size: "lg" }));

    const img = container.querySelector("img") as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.getAttribute("src")).toBe("/logo.png");
    // Decorative: the accessible name lives in sr-only text.
    expect(img.getAttribute("alt")).toBe("");
    expect(container.querySelector(".sr-only")?.textContent).toBe("HB Wallet");
    // No separate text wordmark next to the image anymore.
    expect(container.textContent).toBe("HB Wallet");
    expect(container.querySelectorAll("img")).toHaveLength(1);
  });

  it("scales the logo with the requested size while keeping the 670:192 ratio", () => {
    const { container, rerender } = render(h(Brand, { size: "sm" }));
    expect(container.querySelector("img")?.getAttribute("width")).toBe("100");

    rerender(h(Brand, { size: "md" }));
    expect(container.querySelector("img")?.getAttribute("width")).toBe("130");

    rerender(h(Brand, { size: "lg" }));
    const img = container.querySelector("img");
    expect(img?.getAttribute("width")).toBe("190");
    expect(img?.getAttribute("height")).toBe("54");
  });
});
