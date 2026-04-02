import { describe, expect, it, vi } from "vitest";
import {
  buildSessionSwitcherItems,
  createSessionSwitcherOverlay,
  formatSessionSwitcherPreview,
  formatSessionSwitcherStatus,
} from "./tui-session-switcher.js";

describe("tui session switcher", () => {
  it("formats session rows with agent, status, relative time, and truncated preview", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-01T19:00:00.000Z"));
    try {
      const items = buildSessionSwitcherItems({
        sessions: [
          {
            key: "agent:paco:main",
            derivedTitle: "Alpha project",
            status: "running",
            updatedAt: Date.UTC(2026, 3, 1, 18, 58, 0),
            lastMessagePreview:
              "This is a very long last message preview that should be shortened before it reaches the overlay list.",
          },
        ],
        formatSessionKey: (key) => key.replace(/^agent:[^:]+:/, ""),
        agentNames: new Map([["paco", "Paco"]]),
      });

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        value: "agent:paco:main",
        label: "Alpha project (main)",
      });
      expect(items[0]?.description).toContain("Paco");
      expect(items[0]?.description).toContain("running");
      expect(items[0]?.description).toContain("2m ago");
      expect(items[0]?.description).toContain(
        "This is a very long last message preview that should be sho…",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("navigates with arrow keys", () => {
    const overlay = createSessionSwitcherOverlay({
      sessions: [
        { key: "agent:paco:one", updatedAt: 1 },
        { key: "agent:paco:two", updatedAt: 2 },
      ],
      formatSessionKey: (key) => key.replace(/^agent:[^:]+:/, ""),
      agentNames: new Map([["paco", "Paco"]]),
    });

    expect(overlay.getSelectedItem()?.value).toBe("agent:paco:one");

    overlay.handleInput("\x1b[B");
    expect(overlay.getSelectedItem()?.value).toBe("agent:paco:two");

    overlay.handleInput("\x1b[A");
    expect(overlay.getSelectedItem()?.value).toBe("agent:paco:one");
  });

  it("triggers selection on enter", () => {
    const overlay = createSessionSwitcherOverlay({
      sessions: [
        { key: "agent:paco:one", updatedAt: 1 },
        { key: "agent:paco:two", updatedAt: 2 },
      ],
      formatSessionKey: (key) => key.replace(/^agent:[^:]+:/, ""),
      agentNames: new Map([["paco", "Paco"]]),
    });
    const onSelect = vi.fn();
    overlay.onSelect = onSelect;

    overlay.handleInput("\x1b[B");
    overlay.handleInput("\r");

    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        value: "agent:paco:two",
      }),
    );
  });

  it("normalizes status buckets for the overlay", () => {
    expect(formatSessionSwitcherStatus("running")).toBe("running");
    expect(formatSessionSwitcherStatus("done")).toBe("done");
    expect(formatSessionSwitcherStatus("failed")).toBe("done");
    expect(formatSessionSwitcherStatus(undefined)).toBe("idle");
  });

  it("normalizes and truncates previews", () => {
    expect(formatSessionSwitcherPreview("  hello\nthere  ")).toBe("hello there");
    expect(formatSessionSwitcherPreview("abcdefghij", 5)).toBe("abcd…");
    expect(formatSessionSwitcherPreview("   ")).toBeUndefined();
  });
});
