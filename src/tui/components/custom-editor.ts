import { Editor, Key, matchesKey } from "@mariozechner/pi-tui";
import type { TuiKeybindingResolver } from "../shortcut-bindings.js";

export class CustomEditor extends Editor {
  private readonly keybindings: TuiKeybindingResolver;

  onEscape?: () => void;
  onCtrlC?: () => void;
  onCtrlD?: () => void;
  onCtrlG?: () => void;
  onCommandPalette?: () => void;
  onCtrlL?: () => void;
  onCtrlO?: () => void;
  onChatSearch?: () => void;
  onProjectSwitcher?: () => void;
  onSessionSwitcherLegacy?: () => void;
  onSessionSwitcher?: () => void;
  onCtrlT?: () => void;
  onCtrlQuestion?: () => void;
  onShiftTab?: () => void;
  onAltEnter?: () => void;
  onViewDiff?: () => void;
  onViewFile?: () => void;

  constructor(
    tui: ConstructorParameters<typeof Editor>[0],
    theme: ConstructorParameters<typeof Editor>[1],
    keybindings: TuiKeybindingResolver,
  ) {
    super(tui, theme);
    this.keybindings = keybindings;
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.alt("enter")) && this.onAltEnter) {
      this.onAltEnter();
      return;
    }
    if (this.keybindings.matches("helpOverlay", data) && this.onCtrlQuestion) {
      this.onCtrlQuestion();
      return;
    }
    if (this.keybindings.matches("modelPicker", data) && this.onCtrlL) {
      this.onCtrlL();
      return;
    }
    if (this.keybindings.matches("toggleAllTools", data) && this.onCtrlO) {
      this.onCtrlO();
      return;
    }
    if (this.keybindings.matches("chatSearch", data) && this.onChatSearch) {
      this.onChatSearch();
      return;
    }
    if (this.keybindings.matches("commandPalette", data) && this.onCommandPalette) {
      this.onCommandPalette();
      return;
    }
    if (this.keybindings.matches("projectSwitcher", data) && this.onProjectSwitcher) {
      this.onProjectSwitcher();
      return;
    }
    if (this.keybindings.matches("sessionSwitcherLegacy", data) && this.onSessionSwitcherLegacy) {
      this.onSessionSwitcherLegacy();
      return;
    }
    if (this.keybindings.matches("sessionSwitcher", data) && this.onSessionSwitcher) {
      this.onSessionSwitcher();
      return;
    }
    if (this.keybindings.matches("agentPicker", data) && this.onCtrlG) {
      this.onCtrlG();
      return;
    }
    if (this.keybindings.matches("thinkingToggle", data) && this.onCtrlT) {
      this.onCtrlT();
      return;
    }
    if (this.keybindings.matches("viewDiff", data) && this.onViewDiff) {
      this.onViewDiff();
      return;
    }
    if (this.keybindings.matches("viewFile", data) && this.onViewFile) {
      this.onViewFile();
      return;
    }
    if (this.keybindings.matches("prevTool", data) && this.onShiftTab) {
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
