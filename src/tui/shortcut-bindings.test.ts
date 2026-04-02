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
          projectSwitcher: "ctrl+b",
          sessionSwitcher: "ctrl+b",
          toggleTool: "space",
        },
      }),
    ).toMatchObject({
      projectSwitcher: "ctrl+b",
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

    resolver.rebind("chatSearch", "ctrl+k");
    resolver.rebind("helpOverlay", "ctrl+h");
    resolver.rebind("inspectTool", "space");
    resolver.rebind("toggleAllTools", "ctrl+e");
    resolver.rebind("viewDiff", "ctrl+d");
    resolver.rebind("viewFile", "ctrl+f");

    const content = buildShortcutHelpContent();

    expect(content).toContain("Ctrl+K");
    expect(content).toContain("Ctrl+H");
    expect(content).toContain("Space");
    expect(content).toContain("Ctrl+E");
    expect(content).toContain("Ctrl+D");
    expect(content).toContain("Ctrl+F");
    expect(CUSTOM_EDITOR_SHORTCUTS.some((binding) => binding.id === "helpOverlay")).toBe(true);
  });

  it("leaves view actions unassigned by default", () => {
    const resolver = createTuiKeybindingResolver();

    expect(resolver.getBindings().viewDiff).toBe("");
    expect(resolver.getBindings().viewFile).toBe("");
    expect(resolver.getBinding("viewDiff").matches("ctrl+d")).toBe(false);
  });

  it("binds tool inspection to i by default", () => {
    const resolver = createTuiKeybindingResolver();

    expect(resolver.getBindings().inspectTool).toBe("i");
    expect(resolver.getBinding("inspectTool").matches("i")).toBe(true);
  });

  it("binds the project switcher to ctrl+p by default", () => {
    const resolver = createTuiKeybindingResolver();

    expect(resolver.getBindings().projectSwitcher).toBe("ctrl+p");
    expect(resolver.getBinding("projectSwitcher").display).toBe("Ctrl+P");
    expect(resolver.getBindings().sessionSwitcherLegacy).toBe("");
  });

  it("binds chat search to ctrl+f by default", () => {
    const resolver = createTuiKeybindingResolver();

    expect(resolver.getBindings().chatSearch).toBe("ctrl+f");
    expect(resolver.getBinding("chatSearch").display).toBe("Ctrl+F");
  });

  it("binds the command palette to ctrl+k by default", () => {
    const resolver = createTuiKeybindingResolver();

    expect(resolver.getBindings().commandPalette).toBe("ctrl+k");
    expect(resolver.getBinding("commandPalette").display).toBe("Ctrl+K");
  });
});
