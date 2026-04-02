import { describe, expect, it } from "vitest";
import { getSlashCommands } from "./commands.js";
import { buildShortcutHelpContent, buildShortcutHelpSections } from "./shortcut-help.js";

describe("shortcut help", () => {
  it("includes the requested sections", () => {
    expect(buildShortcutHelpSections().map((section) => section.title)).toEqual([
      "Composer",
      "Navigation",
      "Overlays",
      "Session",
      "General",
    ]);
  });

  it("includes all registered slash commands", () => {
    const content = buildShortcutHelpContent();

    for (const command of getSlashCommands()) {
      expect(content).toContain(`/${command.name}`);
    }
    expect(content).toContain("/help keys");
  });

  it("includes the keyboard shortcut help entry points", () => {
    const content = buildShortcutHelpContent();

    expect(content).toContain("Ctrl+?");
    expect(content).toContain("/keys");
    expect(content).toContain("/shortcuts");
  });
});
