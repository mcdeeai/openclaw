import type { SlashCommand } from "@mariozechner/pi-tui";
import { listChatCommands, listChatCommandsForConfig } from "../auto-reply/commands-registry.js";
import { formatThinkingLevels, listThinkingLevelLabels } from "../auto-reply/thinking.js";
import type { OpenClawConfig } from "../config/types.js";

const VERBOSE_LEVELS = ["on", "off"];
const FAST_LEVELS = ["status", "on", "off"];
const REASONING_LEVELS = ["on", "off"];
const ELEVATED_LEVELS = ["on", "off", "ask", "full"];
const ACTIVATION_LEVELS = ["mention", "always"];
const USAGE_FOOTER_LEVELS = ["off", "tokens", "full"];
const REBIND_ACTIONS = [
  "agentPicker",
  "chatSearch",
  "commandPalette",
  "helpOverlay",
  "inspectTool",
  "modelPicker",
  "nextTool",
  "projectSwitcher",
  "prevTool",
  "sessionSwitcher",
  "sessionSwitcherLegacy",
  "thinkingToggle",
  "toggleAllTools",
  "toggleTool",
  "viewDiff",
  "viewFile",
];

export type ParsedCommand = {
  name: string;
  args: string;
};

export type SlashCommandOptions = {
  cfg?: OpenClawConfig;
  provider?: string;
  model?: string;
};

const COMMAND_ALIASES: Record<string, string> = {
  command: "palette",
  elev: "elevated",
  find: "search",
  grep: "search",
  proj: "project",
  thinking: "think",
  shortcuts: "keys",
};

type BuiltInSlashCommandDefinition = {
  name: string;
  description: string;
  aliases?: string[];
  getArgumentCompletions?: SlashCommand["getArgumentCompletions"];
};

export type SlashCommandReferenceEntry = {
  invocation: string;
  description: string;
  canonicalName: string;
};

function createLevelCompletion(
  levels: string[],
): NonNullable<SlashCommand["getArgumentCompletions"]> {
  return (prefix) =>
    levels
      .filter((value) => value.startsWith(prefix.toLowerCase()))
      .map((value) => ({
        value,
        label: value,
      }));
}

export function parseCommand(input: string): ParsedCommand {
  const trimmed = input.replace(/^\//, "").trim();
  if (!trimmed) {
    return { name: "", args: "" };
  }
  const [name, ...rest] = trimmed.split(/\s+/);
  const normalized = name.toLowerCase();
  return {
    name: COMMAND_ALIASES[normalized] ?? normalized,
    args: rest.join(" ").trim(),
  };
}

export function getSlashCommands(options: SlashCommandOptions = {}): SlashCommand[] {
  const thinkLevels = listThinkingLevelLabels(options.provider, options.model);
  const verboseCompletions = createLevelCompletion(VERBOSE_LEVELS);
  const fastCompletions = createLevelCompletion(FAST_LEVELS);
  const reasoningCompletions = createLevelCompletion(REASONING_LEVELS);
  const usageCompletions = createLevelCompletion(USAGE_FOOTER_LEVELS);
  const elevatedCompletions = createLevelCompletion(ELEVATED_LEVELS);
  const activationCompletions = createLevelCompletion(ACTIVATION_LEVELS);
  const commands: SlashCommand[] = [];
  const builtInCommands: BuiltInSlashCommandDefinition[] = [
    { name: "help", description: "Show slash command help" },
    { name: "status", description: "Show gateway status summary" },
    {
      name: "search",
      description: "Search the current chat log",
      aliases: ["find", "grep"],
    },
    { name: "agent", description: "Switch agent (or open picker)" },
    { name: "agents", description: "Open agent picker" },
    { name: "session", description: "Switch session (or open picker)" },
    { name: "sessions", description: "Open session picker" },
    { name: "project", description: "Switch project working directory", aliases: ["proj"] },
    {
      name: "model",
      description: "Set model (or open picker)",
    },
    { name: "models", description: "Open model picker" },
    {
      name: "think",
      description: "Set thinking level",
      aliases: ["thinking"],
      getArgumentCompletions: (prefix) =>
        thinkLevels
          .filter((v) => v.startsWith(prefix.toLowerCase()))
          .map((value) => ({ value, label: value })),
    },
    {
      name: "fast",
      description: "Set fast mode on/off",
      getArgumentCompletions: fastCompletions,
    },
    {
      name: "verbose",
      description: "Set verbose on/off",
      getArgumentCompletions: verboseCompletions,
    },
    {
      name: "reasoning",
      description: "Set reasoning on/off",
      getArgumentCompletions: reasoningCompletions,
    },
    {
      name: "usage",
      description: "Toggle per-response usage line",
      getArgumentCompletions: usageCompletions,
    },
    {
      name: "elevated",
      description: "Set elevated on/off/ask/full",
      aliases: ["elev"],
      getArgumentCompletions: elevatedCompletions,
    },
    {
      name: "activation",
      description: "Set group activation",
      getArgumentCompletions: activationCompletions,
    },
    { name: "abort", description: "Abort active run" },
    { name: "jobs", description: "Show background activity summary" },
    { name: "view", description: "Open a file viewer overlay for a path" },
    {
      name: "diff",
      description: "Open a git diff overlay for the current working directory or file",
    },
    {
      name: "inspect",
      description: "Open the inspector overlay for the selected tool",
    },
    {
      name: "rebind",
      description: "Rebind a TUI shortcut for this session",
      getArgumentCompletions: (prefix) =>
        REBIND_ACTIONS.filter((value) => value.startsWith(prefix)).map((value) => ({
          value,
          label: value,
        })),
    },
    {
      name: "keys",
      description: "Show keyboard shortcuts and slash commands",
      aliases: ["shortcuts"],
    },
    {
      name: "palette",
      description: "Open the command palette",
      aliases: ["command"],
    },
    { name: "new", description: "Reset the session" },
    { name: "reset", description: "Reset the session" },
    { name: "settings", description: "Open settings" },
    { name: "exit", description: "Exit the TUI", aliases: ["quit"] },
  ];

  for (const command of builtInCommands) {
    commands.push({
      name: command.name,
      description: command.description,
      getArgumentCompletions: command.getArgumentCompletions,
    });
    for (const alias of command.aliases ?? []) {
      commands.push({
        name: alias,
        description: `Alias for /${command.name}`,
        getArgumentCompletions: command.getArgumentCompletions,
      });
    }
  }

  const seen = new Set(commands.map((command) => command.name));
  const gatewayCommands = options.cfg ? listChatCommandsForConfig(options.cfg) : listChatCommands();
  for (const command of gatewayCommands) {
    const aliases = command.textAliases.length > 0 ? command.textAliases : [`/${command.key}`];
    for (const alias of aliases) {
      const name = alias.replace(/^\//, "").trim();
      if (!name || seen.has(name)) {
        continue;
      }
      seen.add(name);
      commands.push({ name, description: command.description });
    }
  }

  return commands;
}

export function getSlashCommandReferenceEntries(
  options: SlashCommandOptions = {},
): SlashCommandReferenceEntry[] {
  const entries: SlashCommandReferenceEntry[] = getSlashCommands(options).map((command) => ({
    invocation: `/${command.name}`,
    description: command.description ?? "",
    canonicalName: parseCommand(`/${command.name}`).name || command.name,
  }));

  entries.push({
    invocation: "/help keys",
    description: "Open keyboard shortcuts and slash commands help",
    canonicalName: "keys",
  });

  return entries;
}

export function helpText(options: SlashCommandOptions = {}): string {
  const thinkLevels = formatThinkingLevels(options.provider, options.model, "|");
  return [
    "Slash commands:",
    "/help",
    "/commands",
    "/status",
    "/search <query>",
    "/find <query>",
    "/grep <query>",
    "/agent <id> (or /agents)",
    "/session <key> (or /sessions)",
    "/project (or /proj)",
    "/model <provider/model> (or /models)",
    `/think <${thinkLevels}>`,
    `/thinking <${thinkLevels}>`,
    "/fast <status|on|off>",
    "/verbose <on|off>",
    "/reasoning <on|off>",
    "/usage <off|tokens|full>",
    "/elevated <on|off|ask|full>",
    "/elev <on|off|ask|full>",
    "/activation <mention|always>",
    "/rebind <action> <key>",
    "/keys",
    "/shortcuts",
    "/help keys",
    "/palette",
    "/command",
    "/new or /reset",
    "/abort",
    "/jobs",
    "/view <path>",
    "/diff [path]",
    "/settings",
    "/exit",
  ].join("\n");
}
