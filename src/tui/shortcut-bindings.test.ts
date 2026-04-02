import { describe, expect, it } from "vitest";
import {
  CUSTOM_EDITOR_SHORTCUTS,
  DEFAULT_TUI_KEYBINDINGS,
  createTuiKeybindingResolver,
  resolveTuiKeybindings,
} from "./shortcut-bindings.js";
import { buildShortcutHelpContent } from "./shortcut-help.js";

describe("tui keybindings", () => {
  it("resolves the default shortcut map", () => {
    expect(resolveTuiKeybindings()).toEqual(DEFAULT_TUI_KEYBINDINGS);
  });

  it("merges config overrides on top of the defaults", () => {
    expect(
      resolveTuiKeybindings({
        config: {
          sessionSwitcher: "ctrl+b",
          toggleTool: "space",
        },
      }),
    ).toMatchObject({
      sessionSwitcher: "ctrl+b",
      toggleTool: "space",
      helpOverlay: DEFAULT_TUI_KEYBINDINGS.helpOverlay,
    });
  });

  it("supports runtime rebinding for the current session", () => {
    const resolver = createTuiKeybindingResolver({
      sessionSwitcher: "ctrl+b",
    });

    const binding = resolver.rebind("sessionSwitcher", "ctrl+r");

    expect(binding.sequence).toBe("ctrl+r");
    expect(resolver.getBindings().sessionSwitcher).toBe("ctrl+r");
  });

  it("updates help content when bindings are remapped", () => {
    const resolver = createTuiKeybindingResolver();

    resolver.rebind("helpOverlay", "ctrl+h");
    resolver.rebind("toggleAllTools", "ctrl+e");

    const content = buildShortcutHelpContent();

    expect(content).toContain("Ctrl+H");
    expect(content).toContain("Ctrl+E");
    expect(CUSTOM_EDITOR_SHORTCUTS.some((binding) => binding.id === "helpOverlay")).toBe(true);
  });
});
