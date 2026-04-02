import { describe, expect, it, vi } from "vitest";
import {
  buildProjectSwitcherItems,
  createProjectSwitcherOverlay,
  findActiveProjectName,
} from "./tui-project-switcher.js";

describe("tui project switcher", () => {
  it("builds overlay rows from configured project names and paths", () => {
    const items = buildProjectSwitcherItems([
      { name: "ClawRank", path: "/Users/mcdee/Projects/clawrank-v2" },
      { name: "Workspace", path: "/Users/mcdee/.openclaw/workspace" },
    ]);

    expect(items).toEqual([
      expect.objectContaining({
        value: "/Users/mcdee/Projects/clawrank-v2",
        label: "ClawRank",
        description: "/Users/mcdee/Projects/clawrank-v2",
      }),
      expect.objectContaining({
        value: "/Users/mcdee/.openclaw/workspace",
        label: "Workspace",
        description: "/Users/mcdee/.openclaw/workspace",
      }),
    ]);
  });

  it("navigates with arrow keys and selects on enter", () => {
    const overlay = createProjectSwitcherOverlay({
      projects: [
        { name: "ClawRank", path: "/Users/mcdee/Projects/clawrank-v2" },
        { name: "Workspace", path: "/Users/mcdee/.openclaw/workspace" },
      ],
    });
    const onSelect = vi.fn();
    overlay.onSelect = onSelect;

    expect(overlay.getSelectedItem()?.value).toBe("/Users/mcdee/Projects/clawrank-v2");

    overlay.handleInput("\x1b[B");
    expect(overlay.getSelectedItem()?.value).toBe("/Users/mcdee/.openclaw/workspace");

    overlay.handleInput("\r");
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        value: "/Users/mcdee/.openclaw/workspace",
        label: "Workspace",
      }),
    );
  });

  it("resolves the active project name from the current working directory", () => {
    expect(
      findActiveProjectName({
        projects: [
          { name: "ClawRank", path: "/Users/mcdee/Projects/clawrank-v2" },
          { name: "Workspace", path: "/Users/mcdee/.openclaw/workspace" },
        ],
        cwd: "/Users/mcdee/.openclaw/workspace",
      }),
    ).toBe("Workspace");
    expect(
      findActiveProjectName({
        projects: [{ name: "ClawRank", path: "/Users/mcdee/Projects/clawrank-v2" }],
        cwd: "/tmp/other",
      }),
    ).toBeUndefined();
  });
});
