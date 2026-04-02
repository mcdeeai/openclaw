import { describe, expect, it, vi } from "vitest";
import { createTuiKeybindingResolver } from "./shortcut-bindings.js";
import {
  buildCommandPaletteItems,
  createCommandPaletteOverlay,
  executeCommandPaletteItem,
} from "./tui-command-palette.js";

describe("tui command palette", () => {
  it("builds grouped quick actions with live shortcuts and registry-backed utility entries", () => {
    const keybindings = createTuiKeybindingResolver();
    const items = buildCommandPaletteItems({ keybindings });

    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          group: "Navigation",
          label: "Session switcher",
          command: "/sessions",
          shortcut: "Ctrl+S",
        }),
        expect.objectContaining({
          group: "Inspection",
          label: "Search chat",
          command: "/search ",
          shortcut: "Ctrl+F",
        }),
        expect.objectContaining({
          group: "Utility",
          label: "/commands",
          mode: "prefill-command",
        }),
      ]),
    );
  });

  it("filters by aliases and renders group headers", () => {
    const keybindings = createTuiKeybindingResolver();
    const overlay = createCommandPaletteOverlay({ keybindings, maxVisible: 12 });

    for (const ch of "shortcuts") {
      overlay.handleInput(ch);
    }

    expect(overlay.getSelectedItem()).toEqual(
      expect.objectContaining({
        label: "Keys",
        command: "/keys",
      }),
    );

    const output = overlay.render(100).join("\n");
    expect(output).toContain("Navigation");
  });

  it("runs direct actions immediately and prefills arg-based actions", async () => {
    const runCommand = vi.fn().mockResolvedValue(undefined);
    const prefillCommand = vi.fn();

    await executeCommandPaletteItem(
      {
        value: "/jobs",
        label: "Jobs",
        description: "Show background activity summary",
        group: "Navigation",
        mode: "run-command",
        command: "/jobs",
      },
      {
        runCommand,
        prefillCommand,
      },
    );

    await executeCommandPaletteItem(
      {
        value: "/view ",
        label: "View file",
        description: "Open a file viewer overlay for a path",
        group: "Inspection",
        mode: "prefill-command",
        command: "/view ",
      },
      {
        runCommand,
        prefillCommand,
      },
    );

    expect(runCommand).toHaveBeenCalledWith("/jobs");
    expect(prefillCommand).toHaveBeenCalledWith("/view ");
  });
});
