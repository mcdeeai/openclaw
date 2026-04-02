import { Editor, Key, matchesKey } from "@mariozechner/pi-tui";
import { CUSTOM_EDITOR_SHORTCUTS, matchesShortcutBinding } from "../shortcut-bindings.js";

const shortcutHelpBinding = CUSTOM_EDITOR_SHORTCUTS.find(
  (binding) => binding.id === "shortcutHelp",
);
const modelPickerBinding = CUSTOM_EDITOR_SHORTCUTS.find((binding) => binding.id === "modelPicker");
const toolsToggleAllBinding = CUSTOM_EDITOR_SHORTCUTS.find(
  (binding) => binding.id === "toolsToggleAll",
);
const sessionPickerLegacyBinding = CUSTOM_EDITOR_SHORTCUTS.find(
  (binding) => binding.id === "sessionPickerLegacy",
);
const sessionPickerBinding = CUSTOM_EDITOR_SHORTCUTS.find(
  (binding) => binding.id === "sessionPicker",
);
const agentPickerBinding = CUSTOM_EDITOR_SHORTCUTS.find((binding) => binding.id === "agentPicker");
const thinkingToggleBinding = CUSTOM_EDITOR_SHORTCUTS.find(
  (binding) => binding.id === "thinkingToggle",
);
const toolPreviousBinding = CUSTOM_EDITOR_SHORTCUTS.find(
  (binding) => binding.id === "toolPrevious",
);

export class CustomEditor extends Editor {
  onEscape?: () => void;
  onCtrlC?: () => void;
  onCtrlD?: () => void;
  onCtrlG?: () => void;
  onCtrlL?: () => void;
  onCtrlO?: () => void;
  onCtrlP?: () => void;
  onCtrlS?: () => void;
  onCtrlT?: () => void;
  onCtrlQuestion?: () => void;
  onShiftTab?: () => void;
  onAltEnter?: () => void;

  handleInput(data: string): void {
    if (matchesKey(data, Key.alt("enter")) && this.onAltEnter) {
      this.onAltEnter();
      return;
    }
    if (
      shortcutHelpBinding &&
      matchesShortcutBinding(data, shortcutHelpBinding) &&
      this.onCtrlQuestion
    ) {
      this.onCtrlQuestion();
      return;
    }
    if (modelPickerBinding && matchesShortcutBinding(data, modelPickerBinding) && this.onCtrlL) {
      this.onCtrlL();
      return;
    }
    if (
      toolsToggleAllBinding &&
      matchesShortcutBinding(data, toolsToggleAllBinding) &&
      this.onCtrlO
    ) {
      this.onCtrlO();
      return;
    }
    if (
      sessionPickerLegacyBinding &&
      matchesShortcutBinding(data, sessionPickerLegacyBinding) &&
      this.onCtrlP
    ) {
      this.onCtrlP();
      return;
    }
    if (
      sessionPickerBinding &&
      matchesShortcutBinding(data, sessionPickerBinding) &&
      this.onCtrlS
    ) {
      this.onCtrlS();
      return;
    }
    if (agentPickerBinding && matchesShortcutBinding(data, agentPickerBinding) && this.onCtrlG) {
      this.onCtrlG();
      return;
    }
    if (
      thinkingToggleBinding &&
      matchesShortcutBinding(data, thinkingToggleBinding) &&
      this.onCtrlT
    ) {
      this.onCtrlT();
      return;
    }
    if (
      toolPreviousBinding &&
      matchesShortcutBinding(data, toolPreviousBinding) &&
      this.onShiftTab
    ) {
      this.onShiftTab();
      return;
    }
    if (matchesKey(data, Key.escape) && this.onEscape && !this.isShowingAutocomplete()) {
      this.onEscape();
      return;
    }
    if (matchesKey(data, Key.ctrl("c")) && this.onCtrlC) {
      this.onCtrlC();
      return;
    }
    if (matchesKey(data, Key.ctrl("d"))) {
      if (this.getText().length === 0 && this.onCtrlD) {
        this.onCtrlD();
      }
      return;
    }
    super.handleInput(data);
  }
}
