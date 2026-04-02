import { Key, matchesKey, type KeyId } from "@mariozechner/pi-tui";

export type ShortcutBinding = {
  id: string;
  display: string;
  matches: (data: string) => boolean;
};

function createBinding(id: string, display: string, keyIds: KeyId[]): ShortcutBinding {
  return {
    id,
    display,
    matches: (data) => keyIds.some((keyId) => matchesKey(data, keyId)),
  };
}

export const CUSTOM_EDITOR_SHORTCUTS: ShortcutBinding[] = [
  createBinding("shortcutHelp", "Ctrl+?", [Key.ctrl("?"), Key.ctrl("/")]),
  createBinding("modelPicker", "Ctrl+L", [Key.ctrl("l")]),
  createBinding("toolsToggleAll", "Ctrl+O", [Key.ctrl("o")]),
  createBinding("sessionPickerLegacy", "Ctrl+P", [Key.ctrl("p")]),
  createBinding("sessionPicker", "Ctrl+S", [Key.ctrl("s")]),
  createBinding("agentPicker", "Ctrl+G", [Key.ctrl("g")]),
  createBinding("thinkingToggle", "Ctrl+T", [Key.ctrl("t")]),
  createBinding("toolPrevious", "Shift+Tab", [Key.shift("tab")]),
];

export const GLOBAL_TUI_SHORTCUTS: ShortcutBinding[] = [
  createBinding("toolNext", "Tab", [Key.tab]),
  createBinding("toolToggleSelected", "Enter", [Key.enter]),
];

export function matchesShortcutBinding(data: string, binding: ShortcutBinding): boolean {
  return binding.matches(data);
}
