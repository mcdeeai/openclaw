import { describe, expect, it } from "vitest";
import {
  getSlashCommandReferenceEntries,
  getSlashCommands,
  helpText,
  parseCommand,
} from "./commands.js";

describe("parseCommand", () => {
  it("normalizes aliases and keeps command args", () => {
    expect(parseCommand("/elev full")).toEqual({ name: "elevated", args: "full" });
    expect(parseCommand("/find log")).toEqual({ name: "search", args: "log" });
    expect(parseCommand("/grep error")).toEqual({ name: "search", args: "error" });
    expect(parseCommand("/proj")).toEqual({ name: "project", args: "" });
    expect(parseCommand("/thinking high")).toEqual({ name: "think", args: "high" });
    expect(parseCommand("/shortcuts")).toEqual({ name: "keys", args: "" });
    expect(parseCommand("/command")).toEqual({ name: "palette", args: "" });
  });

  it("returns empty name for empty input", () => {
    expect(parseCommand("   ")).toEqual({ name: "", args: "" });
  });
});

describe("getSlashCommands", () => {
  it("provides level completions for built-in toggles", () => {
    const commands = getSlashCommands();
    const verbose = commands.find((command) => command.name === "verbose");
    const activation = commands.find((command) => command.name === "activation");
    expect(verbose?.getArgumentCompletions?.("o")).toEqual([
      { value: "on", label: "on" },
      { value: "off", label: "off" },
    ]);
    expect(activation?.getArgumentCompletions?.("a")).toEqual([
      { value: "always", label: "always" },
    ]);
  });

  it("includes keyboard help aliases", () => {
    const commands = getSlashCommands();

    expect(commands.some((command) => command.name === "view")).toBe(true);
    expect(commands.some((command) => command.name === "diff")).toBe(true);
    expect(commands.some((command) => command.name === "search")).toBe(true);
    expect(commands.some((command) => command.name === "find")).toBe(true);
    expect(commands.some((command) => command.name === "grep")).toBe(true);
    expect(commands.some((command) => command.name === "project")).toBe(true);
    expect(commands.some((command) => command.name === "proj")).toBe(true);
    expect(commands.some((command) => command.name === "keys")).toBe(true);
    expect(commands.some((command) => command.name === "rebind")).toBe(true);
    expect(commands.some((command) => command.name === "shortcuts")).toBe(true);
    expect(commands.some((command) => command.name === "thinking")).toBe(true);
    expect(commands.some((command) => command.name === "palette")).toBe(true);
    expect(commands.some((command) => command.name === "command")).toBe(true);
  });
});

describe("getSlashCommandReferenceEntries", () => {
  it("documents the help keys alias", () => {
    const entries = getSlashCommandReferenceEntries();

    expect(entries).toContainEqual(
      expect.objectContaining({
        invocation: "/help keys",
        canonicalName: "keys",
      }),
    );
  });
});

describe("helpText", () => {
  it("includes slash command help for aliases", () => {
    const output = helpText();
    expect(output).toContain("/elevated <on|off|ask|full>");
    expect(output).toContain("/elev <on|off|ask|full>");
    expect(output).toContain("/thinking <");
    expect(output).toContain("/keys");
    expect(output).toContain("/help keys");
    expect(output).toContain("/palette");
    expect(output).toContain("/command");
    expect(output).toContain("/rebind <action> <key>");
    expect(output).toContain("/search <query>");
    expect(output).toContain("/find <query>");
    expect(output).toContain("/grep <query>");
    expect(output).toContain("/view <path>");
    expect(output).toContain("/diff [path]");
    expect(output).toContain("/project (or /proj)");
  });
});
