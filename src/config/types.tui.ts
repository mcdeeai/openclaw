export type TuiKeybindingAction =
  | "agentPicker"
  | "chatSearch"
  | "commandPalette"
  | "helpOverlay"
  | "inspectTool"
  | "modelPicker"
  | "nextTool"
  | "projectSwitcher"
  | "prevTool"
  | "sessionSwitcher"
  | "sessionSwitcherLegacy"
  | "thinkingToggle"
  | "viewDiff"
  | "viewFile"
  | "toggleAllTools"
  | "toggleTool";

export type TuiKeybindingsConfig = Partial<Record<TuiKeybindingAction, string>>;

export type TuiProjectConfig = {
  name: string;
  path: string;
};

export type TuiConfig = {
  keybindings?: TuiKeybindingsConfig;
  projects?: TuiProjectConfig[];
};
