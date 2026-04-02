import type { SelectItem } from "@mariozechner/pi-tui";
import type { TuiKeybindingAction } from "../config/types.tui.js";
import type { SlashCommandOptions } from "./commands.js";
import { getSlashCommands, parseCommand } from "./commands.js";
import { createSearchableSelectList } from "./components/selectors.js";
import type { TuiKeybindingResolver } from "./shortcut-bindings.js";

export type CommandPaletteGroup = "Navigation" | "Session" | "Inspection" | "Utility";
export type CommandPaletteActionMode = "run-command" | "prefill-command";

export type CommandPaletteItem = SelectItem & {
  group: CommandPaletteGroup;
  mode: CommandPaletteActionMode;
  command: string;
  shortcut?: string;
  searchText?: string;
};

type CanonicalCommandEntry = {
  name: string;
  description: string;
  aliases: string[];
};

type ExplicitPaletteEntry = {
  canonicalName: string;
  group: CommandPaletteGroup;
  label: string;
  description?: string;
  command: string;
  mode: CommandPaletteActionMode;
  shortcutAction?: TuiKeybindingAction;
  fallbackShortcutAction?: TuiKeybindingAction;
  extraSearchText?: string[];
};

const EXPLICIT_ENTRIES: ExplicitPaletteEntry[] = [
  {
    canonicalName: "sessions",
    group: "Navigation",
    label: "Session switcher",
    command: "/sessions",
    mode: "run-command",
    shortcutAction: "sessionSwitcher",
    fallbackShortcutAction: "sessionSwitcherLegacy",
    extraSearchText: ["/session"],
  },
  {
    canonicalName: "project",
    group: "Navigation",
    label: "Project switcher",
    command: "/project",
    mode: "run-command",
    shortcutAction: "projectSwitcher",
    extraSearchText: ["/proj"],
  },
  {
    canonicalName: "jobs",
    group: "Navigation",
    label: "Jobs",
    command: "/jobs",
    mode: "run-command",
  },
  {
    canonicalName: "keys",
    group: "Navigation",
    label: "Keys",
    command: "/keys",
    mode: "run-command",
    shortcutAction: "helpOverlay",
    extraSearchText: ["/shortcuts", "/help keys"],
  },
  {
    canonicalName: "new",
    group: "Session",
    label: "New session",
    command: "/new",
    mode: "run-command",
    extraSearchText: ["/reset"],
  },
  {
    canonicalName: "model",
    group: "Session",
    label: "Model",
    command: "/model",
    mode: "run-command",
    shortcutAction: "modelPicker",
    extraSearchText: ["/models"],
  },
  {
    canonicalName: "agent",
    group: "Session",
    label: "Agent",
    command: "/agent",
    mode: "run-command",
    shortcutAction: "agentPicker",
    extraSearchText: ["/agents"],
  },
  {
    canonicalName: "think",
    group: "Session",
    label: "Thinking",
    command: "/think ",
    mode: "prefill-command",
    extraSearchText: ["/thinking"],
  },
  {
    canonicalName: "view",
    group: "Inspection",
    label: "View file",
    command: "/view ",
    mode: "prefill-command",
  },
  {
    canonicalName: "diff",
    group: "Inspection",
    label: "Diff",
    command: "/diff",
    mode: "run-command",
    shortcutAction: "viewDiff",
  },
  {
    canonicalName: "inspect",
    group: "Inspection",
    label: "Inspect tool",
    command: "/inspect",
    mode: "run-command",
    shortcutAction: "inspectTool",
  },
  {
    canonicalName: "search",
    group: "Inspection",
    label: "Search chat",
    command: "/search ",
    mode: "prefill-command",
    shortcutAction: "chatSearch",
    extraSearchText: ["/find", "/grep"],
  },
  {
    canonicalName: "settings",
    group: "Utility",
    label: "Settings",
    command: "/settings",
    mode: "run-command",
  },
];

const REMAINING_ARGUMENT_COMMANDS = new Set([
  "activation",
  "elevated",
  "fast",
  "reasoning",
  "rebind",
  "usage",
  "verbose",
]);

function getShortcutDisplay(
  keybindings: TuiKeybindingResolver,
  primary?: TuiKeybindingAction,
  fallback?: TuiKeybindingAction,
): string | undefined {
  if (primary) {
    const binding = keybindings.getBinding(primary);
    if (binding.sequence) {
      return binding.display;
    }
  }
  if (fallback) {
    const binding = keybindings.getBinding(fallback);
    if (binding.sequence) {
      return binding.display;
    }
  }
  return undefined;
}

function formatDescription(text: string, shortcut?: string): string {
  return shortcut ? `${text} · ${shortcut}` : text;
}

function collectCanonicalCommands(
  options: SlashCommandOptions,
): Map<string, CanonicalCommandEntry> {
  const entries = new Map<string, CanonicalCommandEntry>();
  for (const command of getSlashCommands(options)) {
    const canonicalName = parseCommand(`/${command.name}`).name || command.name;
    const existing = entries.get(canonicalName);
    if (existing) {
      existing.aliases.push(command.name);
      continue;
    }
    entries.set(canonicalName, {
      name: canonicalName,
      description: command.description ?? "",
      aliases: [command.name],
    });
  }
  return entries;
}

function buildItemSearchText(params: {
  group: CommandPaletteGroup;
  label: string;
  description: string;
  command: string;
  aliases: string[];
  shortcut?: string;
  extraSearchText?: string[];
}): string {
  return [
    params.group,
    params.label,
    params.description,
    params.command,
    ...params.aliases.map((alias) => `/${alias}`),
    ...(params.extraSearchText ?? []),
    params.shortcut,
  ]
    .filter(Boolean)
    .join(" ");
}

export function buildCommandPaletteItems(params: {
  keybindings: TuiKeybindingResolver;
  slashCommandOptions?: SlashCommandOptions;
}): CommandPaletteItem[] {
  const registry = collectCanonicalCommands(params.slashCommandOptions ?? {});
  const consumed = new Set<string>();
  const items: CommandPaletteItem[] = [];

  for (const entry of EXPLICIT_ENTRIES) {
    const command = registry.get(entry.canonicalName);
    if (!command) {
      continue;
    }
    consumed.add(entry.canonicalName);
    const shortcut = getShortcutDisplay(
      params.keybindings,
      entry.shortcutAction,
      entry.fallbackShortcutAction,
    );
    const description = entry.description ?? command.description;
    items.push({
      value: entry.command,
      label: entry.label,
      description: formatDescription(description, shortcut),
      group: entry.group,
      mode: entry.mode,
      command: entry.command,
      shortcut,
      searchText: buildItemSearchText({
        group: entry.group,
        label: entry.label,
        description,
        command: entry.command,
        aliases: command.aliases,
        shortcut,
        extraSearchText: entry.extraSearchText,
      }),
    });
  }

  const remaining = [...registry.values()]
    .filter((entry) => !consumed.has(entry.name) && entry.name !== "palette")
    .toSorted((left, right) => left.name.localeCompare(right.name));

  for (const entry of remaining) {
    const command = `/${entry.name}${REMAINING_ARGUMENT_COMMANDS.has(entry.name) ? " " : ""}`;
    items.push({
      value: command,
      label: `/${entry.name}`,
      description: entry.description,
      group: "Utility",
      mode: "prefill-command",
      command,
      searchText: buildItemSearchText({
        group: "Utility",
        label: `/${entry.name}`,
        description: entry.description,
        command,
        aliases: entry.aliases,
      }),
    });
  }

  return items;
}

export function createCommandPaletteOverlay(params: {
  keybindings: TuiKeybindingResolver;
  slashCommandOptions?: SlashCommandOptions;
  maxVisible?: number;
}) {
  return createSearchableSelectList(buildCommandPaletteItems(params), params.maxVisible ?? 11);
}

export async function executeCommandPaletteItem(
  item: CommandPaletteItem,
  params: {
    runCommand: (command: string) => Promise<void>;
    prefillCommand: (command: string) => void;
  },
): Promise<void> {
  if (item.mode === "run-command") {
    await params.runCommand(item.command);
    return;
  }
  params.prefillCommand(item.command);
}
