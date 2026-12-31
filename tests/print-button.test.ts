// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { PrintButton } from "@/components/reports/print-button";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PrintButton", () => {
  it("calls window.print() and stays hidden when printed", () => {
    const print = vi.fn();
    Object.defineProperty(window, "print", { value: print, configurable: true, writable: true });

    render(h(PrintButton));
    const button = screen.getByRole("button", { name: "Cetak / Simpan PDF" });
    expect(button.getAttribute("data-print-hide")).not.toBeNull();

    fireEvent.click(button);
    expect(print).toHaveBeenCalledTimes(1);
  });
});
