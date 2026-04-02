export type TuiKeybindingAction =
  | "agentPicker"
  | "helpOverlay"
  | "modelPicker"
  | "nextTool"
  | "prevTool"
  | "sessionSwitcher"
  | "sessionSwitcherLegacy"
  | "thinkingToggle"
  | "toggleAllTools"
  | "toggleTool";

export type TuiKeybindingsConfig = Partial<Record<TuiKeybindingAction, string>>;

export type TuiConfig = {
  keybindings?: TuiKeybindingsConfig;
};
