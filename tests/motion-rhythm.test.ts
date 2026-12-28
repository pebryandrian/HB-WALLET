import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  STAGGER_MAX_STAGGERED,
  STAGGER_STEP_MS,
  staggerDelayMs,
  staggerDelaySeconds,
} from "@/lib/motion";

const APP_DIR = join(process.cwd(), "src", "app", "(app)");

function pageDirsWith(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (!statSync(full).isDirectory()) continue;
    if (readdirSync(full).includes("page.tsx")) out.push(full);
    pageDirsWith(full, out);
  }
  return out;
}

describe("sequential navigation rhythm", () => {
  it("steps each item by a fixed number of milliseconds", () => {
    expect(STAGGER_STEP_MS).toBeGreaterThanOrEqual(30);
    expect(staggerDelayMs(0)).toBe(0);
    expect(staggerDelayMs(1)).toBe(STAGGER_STEP_MS);
    expect(staggerDelayMs(3)).toBe(3 * STAGGER_STEP_MS);
    expect(staggerDelaySeconds(2)).toBeCloseTo((2 * STAGGER_STEP_MS) / 1000);
  });

  it("caps the delay so long lists never wait for seconds", () => {
    const cap = STAGGER_MAX_STAGGERED * STAGGER_STEP_MS;
    expect(staggerDelayMs(STAGGER_MAX_STAGGERED)).toBe(cap);
    expect(staggerDelayMs(100)).toBe(cap);
    expect(staggerDelayMs(-3)).toBe(0);
    // Even the last capped item is visible well under 1.5 s.
    expect(cap).toBeLessThanOrEqual(500);
  });

  it("accepts custom step and max values and clamps negative indexes", () => {
    expect(staggerDelayMs(4, 30, 2)).toBe(60);
    expect(staggerDelayMs(-3, 50, 8)).toBe(0);
    expect(staggerDelayMs(2, 30, 2)).toBe(60);
    expect(Number.isInteger(staggerDelayMs(5, 25))).toBe(true);
  });

  it("gives every (app) page route a loading.tsx so navigation shows a skeleton instantly", () => {
    const dirs = pageDirsWith(APP_DIR);
    expect(dirs.length).toBeGreaterThanOrEqual(12);
    const missing = dirs
      .filter((dir) => !readdirSync(dir).includes("loading.tsx"))
      .map((dir) => dir.replace(APP_DIR, ""));
    expect(missing).toEqual([]);
  });

  it("keeps global entrance CSS backward-filled so finished items leave no transform behind", () => {
    const css = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8");
    // The CSS-only entrance classes animate before hydration; with `both` or
    // `forwards` a finished animation keeps its transform and breaks
    // position: fixed children (FAB, nav, dialogs).
    const entranceBlock = css.slice(css.indexOf("/* Entrance CSS murni"));
    expect(entranceBlock.length).toBeGreaterThan(200);
    expect(entranceBlock).not.toMatch(/\b(?:both|forwards)\b;/);
    expect(entranceBlock).not.toMatch(/\b(?:both|forwards)\s*,/);
    for (const cls of [
      "hb-enter",
      "hb-stagger",
      "hb-page-enter",
      "hb-header-enter",
      "hb-nav-enter",
      "hb-fab-enter",
      "hb-pop",
      "hb-tap",
    ]) {
      expect(entranceBlock).toContain(`.${cls}`);
    }
  });
});
