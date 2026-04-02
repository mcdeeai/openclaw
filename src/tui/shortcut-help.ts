import {
  getKeybindings,
  truncateToWidth,
  wrapTextWithAnsi,
  type Keybinding,
} from "@mariozechner/pi-tui";
import { getSlashCommandReferenceEntries, type SlashCommandOptions } from "./commands.js";
import { CUSTOM_EDITOR_SHORTCUTS, GLOBAL_TUI_SHORTCUTS } from "./shortcut-bindings.js";

export type ShortcutHelpSection = {
  title: string;
  entries: string[];
};

function formatKeyLabel(key: string): string {
  return key
    .split("+")
    .map((part) => {
      if (part.length === 1) {
        return part.toUpperCase();
      }
      return part[0]?.toUpperCase() + part.slice(1);
    })
    .join("+");
}

function formatKeybinding(id: Keybinding): string {
  return getKeybindings()
    .getKeys(id)
    .map((key) => formatKeyLabel(key))
    .join(" / ");
}

function formatCommandEntry(invocation: string, description: string): string {
  return `${invocation} — ${description}`;
}

function takeCommandEntries(
  commands: Map<string, string>,
  names: string[],
  output: string[],
  consumed: Set<string>,
) {
  for (const name of names) {
    if (consumed.has(name)) {
      continue;
    }
    const description = commands.get(name);
    if (!description) {
      continue;
    }
    consumed.add(name);
    output.push(formatCommandEntry(name, description));
  }
}

export function buildShortcutHelpSections(
  options: SlashCommandOptions = {},
): ShortcutHelpSection[] {
  const commands = new Map(
    getSlashCommandReferenceEntries(options).map((entry) => [entry.invocation, entry.description]),
  );
  const consumed = new Set<string>();

  const composerEntries = [
    `${formatKeybinding("tui.input.submit")} — Submit composer`,
    `${formatKeybinding("tui.input.newLine")} — Insert newline`,
    `${formatKeybinding("tui.select.up")} / ${formatKeybinding("tui.select.down")} — History up/down when the composer is empty`,
    "Paste — Multiline paste stays intact; rapid single-line paste bursts are merged when bracketed paste is unavailable",
  ];

  const navigationEntries = [
    `${CUSTOM_EDITOR_SHORTCUTS.find((binding) => binding.id === "sessionPicker")?.display ?? "Ctrl+S"} — Open session switcher`,
    `${GLOBAL_TUI_SHORTCUTS.find((binding) => binding.id === "toolNext")?.display ?? "Tab"} / ${CUSTOM_EDITOR_SHORTCUTS.find((binding) => binding.id === "toolPrevious")?.display ?? "Shift+Tab"} — Select next/previous tool when the composer is empty`,
    `${GLOBAL_TUI_SHORTCUTS.find((binding) => binding.id === "toolToggleSelected")?.display ?? "Enter"} — Expand/collapse selected tool when the composer is empty`,
    `${CUSTOM_EDITOR_SHORTCUTS.find((binding) => binding.id === "toolsToggleAll")?.display ?? "Ctrl+O"} — Expand/collapse all tools`,
  ];

  const overlayEntries = [
    `${CUSTOM_EDITOR_SHORTCUTS.find((binding) => binding.id === "shortcutHelp")?.display ?? "Ctrl+?"} — Open keyboard shortcut help`,
  ];
  takeCommandEntries(
    commands,
    ["/sessions", "/jobs", "/keys", "/shortcuts", "/help keys", "/settings"],
    overlayEntries,
    consumed,
  );

  const sessionEntries: string[] = [];
  takeCommandEntries(
    commands,
    [
      "/new",
      "/reset",
      "/session",
      "/agent",
      "/agents",
      "/model",
      "/models",
      "/think",
      "/thinking",
      "/fast",
      "/verbose",
      "/reasoning",
      "/usage",
      "/elevated",
      "/elev",
      "/activation",
      "/abort",
    ],
    sessionEntries,
    consumed,
  );

  const generalEntries = [
    "Esc — Close the current overlay; dismiss BTW; abort the active run when no overlay is open",
    `${formatKeybinding("tui.select.up")} / ${formatKeybinding("tui.select.down")} / ${formatKeybinding("tui.select.pageUp")} / ${formatKeybinding("tui.select.pageDown")} — Scroll this help overlay`,
  ];
  takeCommandEntries(commands, ["/help", "/status", "/exit", "/quit"], generalEntries, consumed);

  const remaining = [...commands.entries()]
    .filter(([name]) => !consumed.has(name))
    .toSorted(([left], [right]) => left.localeCompare(right));
  for (const [name, description] of remaining) {
    generalEntries.push(formatCommandEntry(name, description));
  }

  return [
    { title: "Composer", entries: composerEntries },
    { title: "Navigation", entries: navigationEntries },
    { title: "Overlays", entries: overlayEntries },
    { title: "Session", entries: sessionEntries },
    { title: "General", entries: generalEntries },
  ];
}

export function buildShortcutHelpContent(options: SlashCommandOptions = {}): string {
  return buildShortcutHelpSections(options)
    .map((section) => [section.title, ...section.entries.map((entry) => `  ${entry}`)].join("\n"))
    .join("\n\n");
}

export function renderShortcutHelpLines(content: string, width: number): string[] {
  const innerWidth = Math.max(10, width - 4);
  const lines: string[] = [];
  for (const rawLine of content.split("\n")) {
    if (!rawLine) {
      lines.push("");
      continue;
    }
    lines.push(...wrapTextWithAnsi(rawLine, innerWidth));
  }
  return lines.map((line) => truncateToWidth(line, innerWidth));
}
