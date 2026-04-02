import { describe, expect, it } from "vitest";
import { OpenClawSchema } from "./zod-schema.js";

describe("OpenClawSchema tui projects", () => {
  it("accepts configured TUI projects and project switcher keybindings", () => {
    const parsed = OpenClawSchema.parse({
      tui: {
        projects: [
          { name: "ClawRank", path: "/Users/mcdee/Projects/clawrank-v2" },
          { name: "Workspace", path: "/Users/mcdee/.openclaw/workspace" },
        ],
        keybindings: {
          commandPalette: "ctrl+k",
          projectSwitcher: "ctrl+p",
          sessionSwitcher: "ctrl+s",
        },
      },
    });

    expect(parsed.tui?.projects).toEqual([
      { name: "ClawRank", path: "/Users/mcdee/Projects/clawrank-v2" },
      { name: "Workspace", path: "/Users/mcdee/.openclaw/workspace" },
    ]);
    expect(parsed.tui?.keybindings?.commandPalette).toBe("ctrl+k");
    expect(parsed.tui?.keybindings?.projectSwitcher).toBe("ctrl+p");
  });
});
