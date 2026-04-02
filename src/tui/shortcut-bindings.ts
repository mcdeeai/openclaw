import { Key, matchesKey, type KeyId } from "@mariozechner/pi-tui";
import type { TuiKeybindingAction, TuiKeybindingsConfig } from "../config/types.tui.js";
import { formatUnassignedBindingDisplay, hasAssignedBinding } from "./tui-artifact-viewer.js";

export type ShortcutBinding = {
  id: TuiKeybindingAction;
  sequence: string;
  display: string;
  matches: (data: string) => boolean;
};

export type ResolvedTuiKeybindingMap = Record<TuiKeybindingAction, string>;
export type TuiKeybindingResolver = ReturnType<typeof createTuiKeybindingResolver>;

const EDITOR_SHORTCUT_ACTIONS = [
  "helpOverlay",
  "modelPicker",
  "toggleAllTools",
  "chatSearch",
  "commandPalette",
  "projectSwitcher",
  "sessionSwitcherLegacy",
  "sessionSwitcher",
  "agentPicker",
  "thinkingToggle",
  "viewDiff",
  "viewFile",
  "prevTool",
] as const satisfies readonly TuiKeybindingAction[];

const GLOBAL_SHORTCUT_ACTIONS = [
  "inspectTool",
  "nextTool",
  "toggleTool",
] as const satisfies readonly TuiKeybindingAction[];

export const DEFAULT_TUI_KEYBINDINGS: ResolvedTuiKeybindingMap = {
  helpOverlay: "ctrl+?",
  inspectTool: "i",
  modelPicker: "ctrl+l",
  toggleAllTools: "ctrl+o",
  chatSearch: "ctrl+f",
  commandPalette: "ctrl+k",
  projectSwitcher: "ctrl+p",
  sessionSwitcherLegacy: "",
  sessionSwitcher: "ctrl+s",
  agentPicker: "ctrl+g",
  thinkingToggle: "ctrl+t",
  viewDiff: "",
  viewFile: "",
  prevTool: "shift+tab",
  nextTool: "tab",
  toggleTool: "enter",
};

export const TUI_KEYBINDING_ACTIONS = Object.freeze(
  Object.keys(DEFAULT_TUI_KEYBINDINGS) as TuiKeybindingAction[],
);

const KEY_DISPLAY_OVERRIDES: Record<string, string> = {
  "ctrl+?": "Ctrl+?",
  "ctrl+/": "Ctrl+/",
  "ctrl+c": "Ctrl+C",
  "ctrl+d": "Ctrl+D",
  "ctrl+f": "Ctrl+F",
  "ctrl+g": "Ctrl+G",
  "ctrl+k": "Ctrl+K",
  "ctrl+l": "Ctrl+L",
  "ctrl+o": "Ctrl+O",
  "ctrl+p": "Ctrl+P",
  "ctrl+s": "Ctrl+S",
  "ctrl+t": "Ctrl+T",
  "": "Unassigned",
  enter: "Enter",
  i: "I",
  "shift+tab": "Shift+Tab",
  tab: "Tab",
};

export const CUSTOM_EDITOR_SHORTCUTS: ShortcutBinding[] = [];
export const GLOBAL_TUI_SHORTCUTS: ShortcutBinding[] = [];

function normalizeKeySequence(sequence: string): string {
  return sequence.trim().toLowerCase().replace(/\s+/g, "");
}

function formatKeySequence(sequence: string): string {
  const normalized = normalizeKeySequence(sequence);
  return KEY_DISPLAY_OVERRIDES[normalized]
    ? KEY_DISPLAY_OVERRIDES[normalized]
    : normalized
        .split("+")
        .map((part) =>
          part.length === 1 ? part.toUpperCase() : part.slice(0, 1).toUpperCase() + part.slice(1),
        )
        .join("+");
}

function getMatchableSequences(sequence: string): KeyId[] {
  const normalized = normalizeKeySequence(sequence);
  if (normalized === "ctrl+?") {
    return ["ctrl+?", Key.ctrl("?"), Key.ctrl("/")];
  }
  return [normalized as KeyId];
}

function createBinding(id: TuiKeybindingAction, sequence: string): ShortcutBinding {
  const normalized = normalizeKeySequence(sequence);
  if (!hasAssignedBinding(normalized)) {
    return {
      id,
      sequence: "",
      display: formatUnassignedBindingDisplay(),
      matches: () => false,
    };
  }
  const matchableSequences = getMatchableSequences(normalized);
  return {
    id,
    sequence: normalized,
    display: formatKeySequence(normalized),
    matches: (data) => matchableSequences.some((keyId) => matchesKey(data, keyId)),
  };
}

function sanitizeKeybindingOverrides(
  overrides?: TuiKeybindingsConfig,
): Partial<ResolvedTuiKeybindingMap> {
  if (!overrides) {
    return {};
  }
  const next: Partial<ResolvedTuiKeybindingMap> = {};
  for (const action of TUI_KEYBINDING_ACTIONS) {
    const raw = overrides[action];
    if (typeof raw !== "string") {
      continue;
    }
    const normalized = normalizeKeySequence(raw);
    if (!normalized) {
      continue;
    }
    next[action] = normalized;
  }
  return next;
}

function syncShortcutCollections(bindings: ResolvedTuiKeybindingMap): void {
  CUSTOM_EDITOR_SHORTCUTS.splice(
    0,
    CUSTOM_EDITOR_SHORTCUTS.length,
    ...EDITOR_SHORTCUT_ACTIONS.map((action) => createBinding(action, bindings[action])),
  );
  GLOBAL_TUI_SHORTCUTS.splice(
    0,
    GLOBAL_TUI_SHORTCUTS.length,
    ...GLOBAL_SHORTCUT_ACTIONS.map((action) => createBinding(action, bindings[action])),
  );
}

export function resolveTuiKeybindings(params?: {
  config?: TuiKeybindingsConfig;
  runtime?: TuiKeybindingsConfig;
}): ResolvedTuiKeybindingMap {
  return {
    ...DEFAULT_TUI_KEYBINDINGS,
    ...sanitizeKeybindingOverrides(params?.config),
    ...sanitizeKeybindingOverrides(params?.runtime),
  };
}

export function setActiveTuiKeybindings(
  bindings: ResolvedTuiKeybindingMap,
): ResolvedTuiKeybindingMap {
  syncShortcutCollections(bindings);
  return bindings;
}

export function getShortcutBinding(bindings: ShortcutBinding[], action: TuiKeybindingAction) {
  return bindings.find((binding) => binding.id === action);
}

export function isTuiKeybindingAction(value: string): value is TuiKeybindingAction {
  return TUI_KEYBINDING_ACTIONS.includes(value as TuiKeybindingAction);
}

export function createTuiKeybindingResolver(configOverrides?: TuiKeybindingsConfig) {
  let runtimeOverrides: TuiKeybindingsConfig = {};
  let activeBindings = setActiveTuiKeybindings(resolveTuiKeybindings({ config: configOverrides }));

  const refresh = () => {
    activeBindings = setActiveTuiKeybindings(
      resolveTuiKeybindings({
        config: configOverrides,
        runtime: runtimeOverrides,
      }),
    );
    return activeBindings;
  };

  return {
    listActions(): readonly TuiKeybindingAction[] {
      return TUI_KEYBINDING_ACTIONS;
    },
    getBindings(): ResolvedTuiKeybindingMap {
      return activeBindings;
    },
    getBinding(action: TuiKeybindingAction): ShortcutBinding {
      return createBinding(action, activeBindings[action]);
    },
    matches(action: TuiKeybindingAction, data: string): boolean {
      return this.getBinding(action).matches(data);
    },
    rebind(action: TuiKeybindingAction, sequence: string): ShortcutBinding {
      runtimeOverrides = {
        ...runtimeOverrides,
        [action]: normalizeKeySequence(sequence),
      };
      refresh();
      return this.getBinding(action);
    },
    resetRuntimeOverrides(): void {
      runtimeOverrides = {};
      refresh();
    },
  };
}

syncShortcutCollections(DEFAULT_TUI_KEYBINDINGS);
