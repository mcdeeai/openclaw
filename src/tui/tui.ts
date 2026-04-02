import {
  CombinedAutocompleteProvider,
  Container,
  Key,
  Loader,
  matchesKey,
  ProcessTerminal,
  Text,
  TUI,
} from "@mariozechner/pi-tui";
import { resolveAgentIdByWorkspacePath, resolveDefaultAgentId } from "../agents/agent-scope.js";
import { loadConfig, type OpenClawConfig } from "../config/config.js";
import {
  buildAgentMainSessionKey,
  normalizeAgentId,
  normalizeMainKey,
  parseAgentSessionKey,
} from "../routing/session-key.js";
import { getSlashCommands } from "./commands.js";
import { ArtifactViewerOverlay } from "./components/artifact-viewer-overlay.js";
import { BackgroundStatusOverlay } from "./components/background-status-overlay.js";
import { ChatLog } from "./components/chat-log.js";
import { ChatSearchOverlay } from "./components/chat-search-overlay.js";
import { CustomEditor } from "./components/custom-editor.js";
import { ShortcutHelpOverlay } from "./components/shortcut-help-overlay.js";
import { ToolInspectorOverlay } from "./components/tool-inspector-overlay.js";
import { GatewayChatClient } from "./gateway-chat.js";
import { createTuiKeybindingResolver } from "./shortcut-bindings.js";
import { buildShortcutHelpContent } from "./shortcut-help.js";
import { editorTheme, theme } from "./theme/theme.js";
import { readArtifactFile, readGitDiff } from "./tui-artifact-viewer.js";
import {
  formatBackgroundStatusIndicator,
  formatBackgroundStatusOverlay,
  summarizeBackgroundStatus,
  type BackgroundStatusSnapshot,
} from "./tui-background-status.js";
import {
  cycleChatSearchIndex,
  formatChatSearchTimestamp,
  type ChatSearchMatch,
} from "./tui-chat-search.js";
import { createCommandHandlers } from "./tui-command-handlers.js";
import { createCommandPaletteOverlay, executeCommandPaletteItem } from "./tui-command-palette.js";
import { createEventHandlers } from "./tui-event-handlers.js";
import { formatTokens } from "./tui-formatters.js";
import { formatTuiHeader, formatTuiSessionKeyLabel } from "./tui-header.js";
import { createLocalShellRunner } from "./tui-local-shell.js";
import { createOverlayHandlers } from "./tui-overlays.js";
import { findActiveProjectName } from "./tui-project-switcher.js";
import { createSessionActions } from "./tui-session-actions.js";
import {
  createEditorSubmitHandler,
  createGapRecoveryHandler,
  createSubmitBurstCoalescer,
  shouldEnablePasteBurstCoalescing,
  shouldEnableWindowsGitBashPasteFallback,
} from "./tui-submit.js";
import { resolveToolInspectorSelection } from "./tui-tool-inspector.js";
import type {
  AgentSummary,
  SessionInfo,
  SessionScope,
  TuiOptions,
  TuiStateAccess,
} from "./tui-types.js";
import { buildWaitingStatusMessage, defaultWaitingPhrases } from "./tui-waiting.js";

export { resolveFinalAssistantText } from "./tui-formatters.js";
export type { TuiOptions } from "./tui-types.js";
export {
  createEditorSubmitHandler,
  createGapRecoveryHandler,
  createSubmitBurstCoalescer,
  shouldEnablePasteBurstCoalescing,
  shouldEnableWindowsGitBashPasteFallback,
} from "./tui-submit.js";

export function resolveTuiSessionKey(params: {
  raw?: string;
  sessionScope: SessionScope;
  currentAgentId: string;
  sessionMainKey: string;
}) {
  const trimmed = (params.raw ?? "").trim();
  if (!trimmed) {
    if (params.sessionScope === "global") {
      return "global";
    }
    return buildAgentMainSessionKey({
      agentId: params.currentAgentId,
      mainKey: params.sessionMainKey,
    });
  }
  if (trimmed === "global" || trimmed === "unknown") {
    return trimmed;
  }
  if (trimmed.startsWith("agent:")) {
    return trimmed.toLowerCase();
  }
  return `agent:${params.currentAgentId}:${trimmed.toLowerCase()}`;
}

export function resolveInitialTuiAgentId(params: {
  cfg: OpenClawConfig;
  fallbackAgentId: string;
  initialSessionInput?: string;
  cwd?: string;
}) {
  const parsed = parseAgentSessionKey((params.initialSessionInput ?? "").trim());
  if (parsed?.agentId) {
    return normalizeAgentId(parsed.agentId);
  }

  const inferredFromWorkspace = resolveAgentIdByWorkspacePath(
    params.cfg,
    params.cwd ?? process.cwd(),
  );
  if (inferredFromWorkspace) {
    return inferredFromWorkspace;
  }

  return normalizeAgentId(params.fallbackAgentId);
}

export function resolveGatewayDisconnectState(reason?: string): {
  connectionStatus: string;
  activityStatus: string;
  pairingHint?: string;
} {
  const reasonLabel = reason?.trim() ? reason.trim() : "closed";
  if (/pairing required/i.test(reasonLabel)) {
    return {
      connectionStatus: `gateway disconnected: ${reasonLabel}`,
      activityStatus: "pairing required: run openclaw devices list",
      pairingHint:
        "Pairing required. Run `openclaw devices list`, approve your request ID, then reconnect.",
    };
  }
  return {
    connectionStatus: `gateway disconnected: ${reasonLabel}`,
    activityStatus: "idle",
  };
}

export function createBackspaceDeduper(params?: { dedupeWindowMs?: number; now?: () => number }) {
  const dedupeWindowMs = Math.max(0, Math.floor(params?.dedupeWindowMs ?? 8));
  const now = params?.now ?? (() => Date.now());
  let lastBackspaceAt = -1;

  return (data: string): string => {
    if (!matchesKey(data, Key.backspace)) {
      return data;
    }
    const ts = now();
    if (lastBackspaceAt >= 0 && ts - lastBackspaceAt <= dedupeWindowMs) {
      return "";
    }
    lastBackspaceAt = ts;
    return data;
  };
}

export function isIgnorableTuiStopError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as { code?: unknown; syscall?: unknown; message?: unknown };
  const code = typeof err.code === "string" ? err.code : "";
  const syscall = typeof err.syscall === "string" ? err.syscall : "";
  const message = typeof err.message === "string" ? err.message : "";
  if (code === "EBADF" && syscall === "setRawMode") {
    return true;
  }
  return /setRawMode/i.test(message) && /EBADF/i.test(message);
}

export function stopTuiSafely(stop: () => void): void {
  try {
    stop();
  } catch (error) {
    if (!isIgnorableTuiStopError(error)) {
      throw error;
    }
  }
}

type CtrlCAction = "clear" | "warn" | "exit";

export function resolveCtrlCAction(params: {
  hasInput: boolean;
  now: number;
  lastCtrlCAt: number;
  exitWindowMs?: number;
}): { action: CtrlCAction; nextLastCtrlCAt: number } {
  const exitWindowMs = Math.max(1, Math.floor(params.exitWindowMs ?? 1000));
  if (params.hasInput) {
    return {
      action: "clear",
      nextLastCtrlCAt: params.now,
    };
  }
  if (params.now - params.lastCtrlCAt <= exitWindowMs) {
    return {
      action: "exit",
      nextLastCtrlCAt: params.lastCtrlCAt,
    };
  }
  return {
    action: "warn",
    nextLastCtrlCAt: params.now,
  };
}

export async function runTui(opts: TuiOptions) {
  const config = loadConfig();
  const initialSessionInput = (opts.session ?? "").trim();
  let sessionScope: SessionScope = (config.session?.scope ?? "per-sender") as SessionScope;
  let sessionMainKey = normalizeMainKey(config.session?.mainKey);
  let agentDefaultId = resolveDefaultAgentId(config);
  let currentAgentId = resolveInitialTuiAgentId({
    cfg: config,
    fallbackAgentId: agentDefaultId,
    initialSessionInput,
    cwd: process.cwd(),
  });
  let agents: AgentSummary[] = [];
  const agentNames = new Map<string, string>();
  let currentSessionKey = "";
  let initialSessionApplied = false;
  let currentSessionId: string | null = null;
  let activeChatRunId: string | null = null;
  let pendingOptimisticUserMessage = false;
  let historyLoaded = false;
  let isConnected = false;
  let wasDisconnected = false;
  let toolsExpanded = false;
  let showThinking = false;
  let pairingHintShown = false;
  let shortcutHintShown = false;
  let backgroundStatus: BackgroundStatusSnapshot | null = null;
  let sessionCount: number | null = null;
  let backgroundPollTimer: NodeJS.Timeout | null = null;
  let lastViewedFilePath: string | null = null;
  let lastChatSearchQuery = "";
  let chatSearchMatches: ChatSearchMatch[] = [];
  let chatSearchIndex = -1;
  let currentWorkingDirectory = process.cwd();
  let currentProjectName = findActiveProjectName({
    projects: config.tui?.projects,
    cwd: currentWorkingDirectory,
  });
  const localRunIds = new Set<string>();
  const localBtwRunIds = new Set<string>();

  const deliverDefault = opts.deliver ?? false;
  const autoMessage = opts.message?.trim();
  let autoMessageSent = false;
  let sessionInfo: SessionInfo = {};
  let lastCtrlCAt = 0;
  let exitRequested = false;
  let activityStatus = "idle";
  let connectionStatus = "connecting";
  let statusTimeout: NodeJS.Timeout | null = null;
  let statusTimer: NodeJS.Timeout | null = null;
  let statusStartedAt: number | null = null;
  let lastActivityStatus = activityStatus;

  const state: TuiStateAccess = {
    get agentDefaultId() {
      return agentDefaultId;
    },
    set agentDefaultId(value) {
      agentDefaultId = value;
    },
    get sessionMainKey() {
      return sessionMainKey;
    },
    set sessionMainKey(value) {
      sessionMainKey = value;
    },
    get sessionScope() {
      return sessionScope;
    },
    set sessionScope(value) {
      sessionScope = value;
    },
    get agents() {
      return agents;
    },
    set agents(value) {
      agents = value;
    },
    get currentAgentId() {
      return currentAgentId;
    },
    set currentAgentId(value) {
      currentAgentId = value;
    },
    get currentSessionKey() {
      return currentSessionKey;
    },
    set currentSessionKey(value) {
      currentSessionKey = value;
    },
    get currentSessionId() {
      return currentSessionId;
    },
    set currentSessionId(value) {
      currentSessionId = value;
    },
    get activeChatRunId() {
      return activeChatRunId;
    },
    set activeChatRunId(value) {
      activeChatRunId = value;
    },
    get pendingOptimisticUserMessage() {
      return pendingOptimisticUserMessage;
    },
    set pendingOptimisticUserMessage(value) {
      pendingOptimisticUserMessage = value;
    },
    get historyLoaded() {
      return historyLoaded;
    },
    set historyLoaded(value) {
      historyLoaded = value;
    },
    get sessionInfo() {
      return sessionInfo;
    },
    set sessionInfo(value) {
      sessionInfo = value;
    },
    get initialSessionApplied() {
      return initialSessionApplied;
    },
    set initialSessionApplied(value) {
      initialSessionApplied = value;
    },
    get isConnected() {
      return isConnected;
    },
    set isConnected(value) {
      isConnected = value;
    },
    get autoMessageSent() {
      return autoMessageSent;
    },
    set autoMessageSent(value) {
      autoMessageSent = value;
    },
    get toolsExpanded() {
      return toolsExpanded;
    },
    set toolsExpanded(value) {
      toolsExpanded = value;
    },
    get showThinking() {
      return showThinking;
    },
    set showThinking(value) {
      showThinking = value;
    },
    get connectionStatus() {
      return connectionStatus;
    },
    set connectionStatus(value) {
      connectionStatus = value;
    },
    get activityStatus() {
      return activityStatus;
    },
    set activityStatus(value) {
      activityStatus = value;
    },
    get statusTimeout() {
      return statusTimeout;
    },
    set statusTimeout(value) {
      statusTimeout = value;
    },
    get lastCtrlCAt() {
      return lastCtrlCAt;
    },
    set lastCtrlCAt(value) {
      lastCtrlCAt = value;
    },
    get currentWorkingDirectory() {
      return currentWorkingDirectory;
    },
    set currentWorkingDirectory(value) {
      currentWorkingDirectory = value;
    },
    get currentProjectName() {
      return currentProjectName;
    },
    set currentProjectName(value) {
      currentProjectName = value;
    },
  };

  const noteLocalRunId = (runId: string) => {
    if (!runId) {
      return;
    }
    localRunIds.add(runId);
    if (localRunIds.size > 200) {
      const [first] = localRunIds;
      if (first) {
        localRunIds.delete(first);
      }
    }
  };

  const forgetLocalRunId = (runId: string) => {
    localRunIds.delete(runId);
  };

  const isLocalRunId = (runId: string) => localRunIds.has(runId);

  const clearLocalRunIds = () => {
    localRunIds.clear();
  };

  const noteLocalBtwRunId = (runId: string) => {
    if (!runId) {
      return;
    }
    localBtwRunIds.add(runId);
    if (localBtwRunIds.size > 200) {
      const [first] = localBtwRunIds;
      if (first) {
        localBtwRunIds.delete(first);
      }
    }
  };

  const forgetLocalBtwRunId = (runId: string) => {
    localBtwRunIds.delete(runId);
  };

  const isLocalBtwRunId = (runId: string) => localBtwRunIds.has(runId);

  const clearLocalBtwRunIds = () => {
    localBtwRunIds.clear();
  };

  const client = await GatewayChatClient.connect({
    url: opts.url,
    token: opts.token,
    password: opts.password,
  });

  const tui = new TUI(new ProcessTerminal());
  const keybindings = createTuiKeybindingResolver(config.tui?.keybindings);
  const dedupeBackspace = createBackspaceDeduper();
  tui.addInputListener((data) => {
    const next = dedupeBackspace(data);
    if (next.length === 0) {
      return { consume: true };
    }
    return { data: next };
  });
  const header = new Text("", 1, 0);
  const statusContainer = new Container();
  const footer = new Text("", 1, 0);
  const chatLog = new ChatLog();
  const editor = new CustomEditor(tui, editorTheme, keybindings);
  const root = new Container();
  root.addChild(header);
  root.addChild(chatLog);
  root.addChild(statusContainer);
  root.addChild(footer);
  root.addChild(editor);

  const updateAutocompleteProvider = () => {
    editor.setAutocompleteProvider(
      new CombinedAutocompleteProvider(
        getSlashCommands({
          cfg: config,
          provider: sessionInfo.modelProvider,
          model: sessionInfo.model,
        }),
        currentWorkingDirectory,
      ),
    );
  };

  tui.addChild(root);
  tui.setFocus(editor);

  const formatSessionKey = (key: string) => formatTuiSessionKeyLabel(key);

  const formatAgentLabel = (id: string) => agentNames.get(id) ?? id;

  const resolveSessionKey = (raw?: string) => {
    return resolveTuiSessionKey({
      raw,
      sessionScope,
      currentAgentId,
      sessionMainKey,
    });
  };

  currentSessionKey = resolveSessionKey(initialSessionInput);

  const updateHeader = () => {
    header.setText(
      theme.header(
        formatTuiHeader({
          cfg: config,
          agentId: currentAgentId,
          agentName: agentNames.get(currentAgentId),
          sessionKey: currentSessionKey,
          currentWorkingDirectory,
          currentProjectName,
          sessionDisplayName: sessionInfo.displayName,
          modelProvider: sessionInfo.modelProvider,
          model: sessionInfo.model,
          sessionCount,
          thinkingLevel: sessionInfo.thinkingLevel,
        }),
      ),
    );
  };

  const busyStates = new Set(["sending", "waiting", "streaming", "running"]);
  let statusText: Text | null = null;
  let statusLoader: Loader | null = null;

  const formatElapsed = (startMs: number) => {
    const totalSeconds = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
    if (totalSeconds < 60) {
      return `${totalSeconds}s`;
    }
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}m ${seconds}s`;
  };

  const ensureStatusText = () => {
    if (statusText) {
      return;
    }
    statusContainer.clear();
    statusLoader?.stop();
    statusLoader = null;
    statusText = new Text("", 1, 0);
    statusContainer.addChild(statusText);
  };

  const ensureStatusLoader = () => {
    if (statusLoader) {
      return;
    }
    statusContainer.clear();
    statusText = null;
    statusLoader = new Loader(
      tui,
      (spinner) => theme.accent(spinner),
      (text) => theme.bold(theme.accentSoft(text)),
      "",
    );
    statusContainer.addChild(statusLoader);
  };

  let waitingTick = 0;
  let waitingTimer: NodeJS.Timeout | null = null;
  let waitingPhrase: string | null = null;

  const updateBusyStatusMessage = () => {
    if (!statusLoader || !statusStartedAt) {
      return;
    }
    const elapsed = formatElapsed(statusStartedAt);

    if (activityStatus === "waiting") {
      waitingTick++;
      statusLoader.setMessage(
        buildWaitingStatusMessage({
          theme,
          tick: waitingTick,
          elapsed,
          connectionStatus,
          phrases: waitingPhrase ? [waitingPhrase] : undefined,
        }),
      );
      return;
    }

    statusLoader.setMessage(`${activityStatus} • ${elapsed} | ${connectionStatus}`);
  };

  const startStatusTimer = () => {
    if (statusTimer) {
      return;
    }
    statusTimer = setInterval(() => {
      if (!busyStates.has(activityStatus)) {
        return;
      }
      updateBusyStatusMessage();
    }, 1000);
  };

  const stopStatusTimer = () => {
    if (!statusTimer) {
      return;
    }
    clearInterval(statusTimer);
    statusTimer = null;
  };

  const startWaitingTimer = () => {
    if (waitingTimer) {
      return;
    }

    // Pick a phrase once per waiting session.
    if (!waitingPhrase) {
      const idx = Math.floor(Math.random() * defaultWaitingPhrases.length);
      waitingPhrase = defaultWaitingPhrases[idx] ?? defaultWaitingPhrases[0] ?? "waiting";
    }

    waitingTick = 0;

    waitingTimer = setInterval(() => {
      if (activityStatus !== "waiting") {
        return;
      }
      updateBusyStatusMessage();
    }, 120);
  };

  const stopWaitingTimer = () => {
    if (!waitingTimer) {
      return;
    }
    clearInterval(waitingTimer);
    waitingTimer = null;
    waitingPhrase = null;
  };

  const renderStatus = () => {
    const isBusy = busyStates.has(activityStatus);
    if (isBusy) {
      if (!statusStartedAt || lastActivityStatus !== activityStatus) {
        statusStartedAt = Date.now();
      }
      ensureStatusLoader();
      if (activityStatus === "waiting") {
        stopStatusTimer();
        startWaitingTimer();
      } else {
        stopWaitingTimer();
        startStatusTimer();
      }
      updateBusyStatusMessage();
    } else {
      statusStartedAt = null;
      stopStatusTimer();
      stopWaitingTimer();
      statusLoader?.stop();
      statusLoader = null;
      ensureStatusText();
      const text = activityStatus ? `${connectionStatus} | ${activityStatus}` : connectionStatus;
      statusText?.setText(theme.dim(text));
    }
    lastActivityStatus = activityStatus;
  };

  const setConnectionStatus = (text: string, ttlMs?: number) => {
    connectionStatus = text;
    renderStatus();
    if (statusTimeout) {
      clearTimeout(statusTimeout);
    }
    if (ttlMs && ttlMs > 0) {
      statusTimeout = setTimeout(() => {
        connectionStatus = isConnected ? "connected" : "disconnected";
        renderStatus();
      }, ttlMs);
    }
  };

  const setActivityStatus = (text: string) => {
    activityStatus = text;
    renderStatus();
  };

  const setWorkingDirectory = (nextPath: string) => {
    currentWorkingDirectory = nextPath;
    currentProjectName = findActiveProjectName({
      projects: config.tui?.projects,
      cwd: currentWorkingDirectory,
    });
    updateAutocompleteProvider();
    updateHeader();
    updateFooter();
    setActivityStatus(`cwd ${currentWorkingDirectory}`);
    tui.requestRender();
  };

  const stopBackgroundPolling = () => {
    if (!backgroundPollTimer) {
      return;
    }
    clearInterval(backgroundPollTimer);
    backgroundPollTimer = null;
  };

  const refreshBackgroundStatus = async () => {
    const [sessionsResult, cronJobsResult] = await Promise.allSettled([
      client.listSessions({
        limit: 200,
      }),
      client.listCronJobs(),
    ]);

    const sessions = sessionsResult.status === "fulfilled" ? sessionsResult.value.sessions : [];
    if (sessionsResult.status === "fulfilled") {
      sessionCount = sessionsResult.value.count ?? sessions.length;
    }
    const cronJobs = cronJobsResult.status === "fulfilled" ? (cronJobsResult.value.jobs ?? []) : [];

    if (sessionsResult.status === "rejected" && cronJobsResult.status === "rejected") {
      return;
    }

    // The gateway status summary only exposes task counts, so recent completions
    // are derived from recent background session rows until a detailed task list
    // is available over the same operator-facing API surface.
    backgroundStatus = summarizeBackgroundStatus({
      sessions,
      cronJobs,
    });
    updateHeader();
    updateFooter();
    tui.requestRender();
  };

  const startBackgroundPolling = () => {
    if (backgroundPollTimer) {
      return;
    }
    backgroundPollTimer = setInterval(() => {
      if (!isConnected) {
        return;
      }
      void refreshBackgroundStatus();
    }, 60_000);
  };

  const updateFooter = () => {
    const sessionKeyLabel = formatSessionKey(currentSessionKey);
    const sessionLabel = sessionInfo.displayName
      ? `${sessionKeyLabel} (${sessionInfo.displayName})`
      : sessionKeyLabel;
    const agentLabel = formatAgentLabel(currentAgentId);
    const modelLabel = sessionInfo.model
      ? sessionInfo.modelProvider
        ? `${sessionInfo.modelProvider}/${sessionInfo.model}`
        : sessionInfo.model
      : "unknown";
    const tokens = formatTokens(sessionInfo.totalTokens ?? null, sessionInfo.contextTokens ?? null);
    const think = sessionInfo.thinkingLevel ?? "off";
    const fast = sessionInfo.fastMode === true;
    const verbose = sessionInfo.verboseLevel ?? "off";
    const reasoning = sessionInfo.reasoningLevel ?? "off";
    const reasoningLabel =
      reasoning === "on" ? "reasoning" : reasoning === "stream" ? "reasoning:stream" : null;
    const backgroundIndicator = backgroundStatus
      ? formatBackgroundStatusIndicator(backgroundStatus)
      : "";
    const footerParts = [
      `agent ${agentLabel}`,
      `session ${sessionLabel}`,
      modelLabel,
      think !== "off" ? `think ${think}` : null,
      fast ? "fast" : null,
      verbose !== "off" ? `verbose ${verbose}` : null,
      reasoningLabel,
      tokens,
      backgroundIndicator || null,
    ].filter(Boolean);
    footer.setText(theme.dim(footerParts.join(" | ")));
  };

  const { openOverlay, closeOverlay } = createOverlayHandlers(tui, editor);
  const btw = {
    showResult: (params: { question: string; text: string; isError?: boolean }) => {
      chatLog.showBtw(params);
    },
    clear: () => {
      chatLog.dismissBtw();
    },
  };

  const initialSessionAgentId = (() => {
    if (!initialSessionInput) {
      return null;
    }
    const parsed = parseAgentSessionKey(initialSessionInput);
    return parsed ? normalizeAgentId(parsed.agentId) : null;
  })();

  const sessionActions = createSessionActions({
    client,
    chatLog,
    btw,
    tui,
    opts,
    state,
    agentNames,
    initialSessionInput,
    initialSessionAgentId,
    resolveSessionKey,
    updateHeader,
    updateFooter,
    updateSessionCount: (count) => {
      sessionCount = count;
    },
    updateAutocompleteProvider,
    setActivityStatus,
    clearLocalRunIds,
  });
  const {
    refreshAgents,
    refreshSessionInfo,
    applySessionInfoFromPatch,
    loadHistory,
    setSession,
    abortActive,
  } = sessionActions;

  const { handleChatEvent, handleAgentEvent, handleBtwEvent } = createEventHandlers({
    chatLog,
    btw,
    tui,
    state,
    setActivityStatus,
    refreshSessionInfo,
    loadHistory,
    noteLocalRunId,
    isLocalRunId,
    forgetLocalRunId,
    clearLocalRunIds,
    isLocalBtwRunId,
    forgetLocalBtwRunId,
    clearLocalBtwRunIds,
  });

  const requestExit = () => {
    if (exitRequested) {
      return;
    }
    exitRequested = true;
    stopBackgroundPolling();
    client.stop();
    stopTuiSafely(() => tui.stop());
    process.exit(0);
  };

  let openCommandPalette = () => {
    const overlay = createCommandPaletteOverlay({
      keybindings,
      slashCommandOptions: {
        cfg: config,
        provider: sessionInfo.modelProvider,
        model: sessionInfo.model,
      },
    });
    overlay.onSelect = (selected) => {
      closeOverlay();
      void executeCommandPaletteItem(selected as Parameters<typeof executeCommandPaletteItem>[0], {
        runCommand: handleCommand,
        prefillCommand: (command) => {
          editor.setText(command);
          tui.requestRender();
        },
      });
      tui.requestRender();
    };
    overlay.onCancel = () => {
      closeOverlay();
      tui.requestRender();
    };
    openOverlay(overlay, {
      width: "80%",
      maxHeight: "70%",
    });
    tui.requestRender();
  };

  const {
    handleCommand,
    sendMessage,
    openModelSelector,
    openAgentSelector,
    openProjectSelector,
    openSessionSelector,
  } = createCommandHandlers({
    client,
    chatLog,
    tui,
    opts,
    state,
    deliverDefault,
    openOverlay,
    closeOverlay,
    refreshSessionInfo,
    applySessionInfoFromPatch,
    loadHistory,
    setSession,
    refreshAgents,
    abortActive,
    projects: config.tui?.projects,
    openBackgroundStatusOverlay,
    openChatSearchOverlay,
    openShortcutHelpOverlay,
    openCommandPalette: () => openCommandPalette(),
    openFileViewerOverlay,
    openDiffViewerOverlay,
    openToolInspectorOverlay,
    setWorkingDirectory,
    setActivityStatus,
    formatSessionKey,
    agentNames,
    noteLocalRunId,
    noteLocalBtwRunId,
    forgetLocalRunId,
    forgetLocalBtwRunId,
    requestExit,
    keybindings,
  });

  const { runLocalShellLine } = createLocalShellRunner({
    chatLog,
    tui,
    openOverlay,
    closeOverlay,
    getCwd: () => currentWorkingDirectory,
  });
  updateAutocompleteProvider();
  const submitHandler = createEditorSubmitHandler({
    editor,
    handleCommand,
    sendMessage,
    handleBangLine: runLocalShellLine,
    showFirstMessageHint: () => {
      if (shortcutHintShown) {
        return;
      }
      shortcutHintShown = true;
      chatLog.addSystem(`hint: ${keybindings.getBinding("helpOverlay").display} or /keys for help`);
      tui.requestRender();
    },
  });
  editor.onSubmit = createSubmitBurstCoalescer({
    submit: submitHandler,
    enabled: shouldEnablePasteBurstCoalescing(),
  });

  editor.onEscape = () => {
    if (chatLog.hasVisibleBtw()) {
      chatLog.dismissBtw();
      tui.requestRender();
      return;
    }
    if (tui.hasOverlay()) {
      closeOverlay();
      tui.requestRender();
      return;
    }
    void abortActive();
  };
  const handleCtrlC = () => {
    const now = Date.now();
    const decision = resolveCtrlCAction({
      hasInput: editor.getText().trim().length > 0,
      now,
      lastCtrlCAt,
    });
    lastCtrlCAt = decision.nextLastCtrlCAt;
    if (decision.action === "clear") {
      editor.setText("");
      setActivityStatus("cleared input; press ctrl+c again to exit");
      tui.requestRender();
      return;
    }
    if (decision.action === "exit") {
      requestExit();
      return;
    }
    setActivityStatus("press ctrl+c again to exit");
    tui.requestRender();
  };
  editor.onCtrlC = () => {
    handleCtrlC();
  };
  editor.onCtrlD = () => {
    requestExit();
  };
  editor.onShiftTab = () => {
    if (editor.getText().length > 0 || editor.isShowingAutocomplete()) {
      return;
    }
    if (!chatLog.selectPreviousTool()) {
      return;
    }
    setActivityStatus("selected previous tool");
    tui.requestRender();
  };
  editor.onCtrlO = () => {
    toolsExpanded = !toolsExpanded;
    chatLog.setToolsExpanded(toolsExpanded);
    setActivityStatus(toolsExpanded ? "tools expanded" : "tools collapsed");
    tui.requestRender();
  };
  editor.onChatSearch = () => {
    const currentText = editor.getText().trim();
    if (currentText) {
      openChatSearchOverlay(currentText);
      return;
    }
    editor.setText(lastChatSearchQuery ? `/search ${lastChatSearchQuery}` : "/search ");
    tui.requestRender();
  };
  editor.onCommandPalette = () => {
    openCommandPalette();
  };
  editor.onCtrlL = () => {
    void openModelSelector();
  };
  editor.onCtrlG = () => {
    void openAgentSelector();
  };
  editor.onProjectSwitcher = () => {
    if (editor.getText().length > 0 || editor.isShowingAutocomplete()) {
      return;
    }
    void openProjectSelector();
  };
  editor.onSessionSwitcherLegacy = () => {
    if (editor.getText().length > 0 || editor.isShowingAutocomplete()) {
      return;
    }
    void openSessionSelector();
  };
  editor.onSessionSwitcher = () => {
    if (editor.getText().length > 0 || editor.isShowingAutocomplete()) {
      return;
    }
    void openSessionSelector();
  };
  editor.onCtrlQuestion = () => {
    openShortcutHelpOverlay();
  };
  editor.onCtrlT = () => {
    showThinking = !showThinking;
    void loadHistory();
  };
  editor.onViewDiff = () => {
    void openDiffViewerOverlay();
  };
  editor.onViewFile = () => {
    if (!lastViewedFilePath) {
      chatLog.addSystem("no recent file viewer target; use /view <path>");
      tui.requestRender();
      return;
    }
    void openFileViewerOverlay(lastViewedFilePath);
  };
  function openBackgroundStatusOverlay() {
    if (tui.hasOverlay()) {
      closeOverlay();
      tui.requestRender();
      return;
    }
    const summary = backgroundStatus ?? {
      activeSubagents: [],
      cronFailures: [],
      recentCompletions: [],
    };
    openOverlay(new BackgroundStatusOverlay(formatBackgroundStatusOverlay(summary)), {
      nonCapturing: true,
      width: "70%",
      maxHeight: "60%",
    });
    tui.requestRender();
  }

  function openShortcutHelpOverlay() {
    if (tui.hasOverlay()) {
      closeOverlay();
      tui.requestRender();
      return;
    }
    openOverlay(
      new ShortcutHelpOverlay({
        content: buildShortcutHelpContent({
          cfg: config,
          provider: sessionInfo.modelProvider,
          model: sessionInfo.model,
        }),
        onClose: () => {
          closeOverlay();
          tui.requestRender();
        },
      }),
      {
        width: "70%",
        maxHeight: "60%",
      },
    );
    tui.requestRender();
  }

  async function openFileViewerOverlay(inputPath: string) {
    try {
      const content = await readArtifactFile({
        cwd: currentWorkingDirectory,
        inputPath,
      });
      lastViewedFilePath = inputPath;
      openOverlay(
        new ArtifactViewerOverlay({
          content,
          onClose: () => {
            closeOverlay();
            tui.requestRender();
          },
        }),
        {
          nonCapturing: true,
          width: "80%",
          maxHeight: "70%",
        },
      );
      setActivityStatus("viewing file");
    } catch (error) {
      chatLog.addSystem(`view failed: ${String(error)}`);
    }
    tui.requestRender();
  }

  async function openDiffViewerOverlay(inputPath?: string) {
    try {
      const content = await readGitDiff({
        cwd: currentWorkingDirectory,
        inputPath,
      });
      openOverlay(
        new ArtifactViewerOverlay({
          content,
          onClose: () => {
            closeOverlay();
            tui.requestRender();
          },
        }),
        {
          nonCapturing: true,
          width: "80%",
          maxHeight: "70%",
        },
      );
      setActivityStatus(inputPath ? "viewing file diff" : "viewing git diff");
    } catch (error) {
      chatLog.addSystem(`diff failed: ${String(error)}`);
    }
    tui.requestRender();
  }

  function openToolInspectorOverlay() {
    const inspection = resolveToolInspectorSelection(chatLog.getSelectedToolExecution());
    if (!inspection.content) {
      chatLog.addSystem(inspection.hint ?? "tool inspector unavailable");
      tui.requestRender();
      return;
    }
    openOverlay(
      new ToolInspectorOverlay({
        content: inspection.content,
        onClose: () => {
          closeOverlay();
          tui.requestRender();
        },
      }),
      {
        nonCapturing: true,
        width: "80%",
        maxHeight: "70%",
      },
    );
    setActivityStatus("inspecting tool");
    tui.requestRender();
  }

  const setSearchActivityStatus = () => {
    const match = chatSearchMatches[chatSearchIndex];
    if (!match) {
      return;
    }
    setActivityStatus(
      `search ${chatSearchIndex + 1}/${chatSearchMatches.length} · ${match.entryType} · ${formatChatSearchTimestamp(match.timestamp)}`,
    );
  };

  function jumpToChatSearchMatch(direction: 1 | -1) {
    if (chatSearchMatches.length === 0) {
      chatLog.addSystem(
        lastChatSearchQuery ? `No matches for: ${lastChatSearchQuery}` : "usage: /search <query>",
      );
      tui.requestRender();
      return;
    }
    chatSearchIndex = cycleChatSearchIndex(chatSearchIndex, chatSearchMatches.length, direction);
    setSearchActivityStatus();
    tui.requestRender();
  }

  function openChatSearchOverlay(query: string) {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) {
      chatLog.addSystem("usage: /search <query>");
      tui.requestRender();
      return;
    }
    const matches = chatLog.search(trimmedQuery);
    lastChatSearchQuery = trimmedQuery;
    chatSearchMatches = matches;
    chatSearchIndex = matches.length > 0 ? 0 : -1;
    if (matches.length === 0) {
      chatLog.addSystem(`No matches for: ${trimmedQuery}`);
      tui.requestRender();
      return;
    }
    openOverlay(
      new ChatSearchOverlay({
        query: trimmedQuery,
        matches,
        selectedIndex: chatSearchIndex,
        onClose: () => {
          closeOverlay();
          tui.requestRender();
        },
        onHighlight: (index) => {
          chatSearchIndex = index;
        },
        onSelect: (index) => {
          chatSearchIndex = index;
          closeOverlay();
          setSearchActivityStatus();
          tui.requestRender();
        },
      }),
      {
        width: "80%",
        maxHeight: "70%",
      },
    );
    setSearchActivityStatus();
    tui.requestRender();
  }

  tui.addInputListener((data) => {
    if (tui.hasOverlay()) {
      return undefined;
    }
    if (editor.getText().length > 0 || editor.isShowingAutocomplete()) {
      return undefined;
    }
    if (matchesKey(data, "n")) {
      jumpToChatSearchMatch(1);
      return { consume: true };
    }
    if (matchesKey(data, "shift+n")) {
      jumpToChatSearchMatch(-1);
      return { consume: true };
    }
    return undefined;
  });

  tui.addInputListener((data) => {
    if (chatLog.hasVisibleBtw()) {
      return undefined;
    }
    if (editor.getText().length > 0 || editor.isShowingAutocomplete()) {
      return undefined;
    }
    if (keybindings.matches("nextTool", data)) {
      if (!chatLog.selectNextTool()) {
        return undefined;
      }
      setActivityStatus("selected next tool");
      tui.requestRender();
      return { consume: true };
    }
    if (keybindings.matches("toggleTool", data)) {
      const toggled = chatLog.toggleSelectedTool();
      if (!toggled) {
        return undefined;
      }
      setActivityStatus(toggled.expanded ? "tool expanded" : "tool collapsed");
      tui.requestRender();
      return { consume: true };
    }
    if (keybindings.matches("inspectTool", data)) {
      if (!chatLog.getSelectedToolExecution()) {
        return undefined;
      }
      openToolInspectorOverlay();
      return { consume: true };
    }
    return undefined;
  });

  tui.addInputListener((data) => {
    if (!chatLog.hasVisibleBtw()) {
      return undefined;
    }
    if (editor.getText().length > 0) {
      return undefined;
    }
    if (matchesKey(data, "enter")) {
      chatLog.dismissBtw();
      tui.requestRender();
      return { consume: true };
    }
    return undefined;
  });

  client.onEvent = (evt) => {
    if (evt.event === "chat") {
      handleChatEvent(evt.payload);
    }
    if (evt.event === "chat.side_result") {
      handleBtwEvent(evt.payload);
    }
    if (evt.event === "agent") {
      handleAgentEvent(evt.payload);
    }
  };

  client.onConnected = () => {
    isConnected = true;
    pairingHintShown = false;
    const reconnected = wasDisconnected;
    wasDisconnected = false;
    setConnectionStatus("connected");
    void (async () => {
      startBackgroundPolling();
      await refreshAgents();
      updateHeader();
      await loadHistory();
      await refreshBackgroundStatus();
      setConnectionStatus(reconnected ? "gateway reconnected" : "gateway connected", 4000);
      tui.requestRender();
      if (!autoMessageSent && autoMessage) {
        autoMessageSent = true;
        await sendMessage(autoMessage);
      }
      updateFooter();
      tui.requestRender();
    })();
  };

  client.onDisconnected = (reason) => {
    isConnected = false;
    wasDisconnected = true;
    historyLoaded = false;
    stopBackgroundPolling();
    backgroundStatus = null;
    sessionCount = null;
    const disconnectState = resolveGatewayDisconnectState(reason);
    setConnectionStatus(disconnectState.connectionStatus, 5000);
    setActivityStatus(disconnectState.activityStatus);
    if (disconnectState.pairingHint && !pairingHintShown) {
      pairingHintShown = true;
      chatLog.addSystem(disconnectState.pairingHint);
    }
    updateHeader();
    updateFooter();
    tui.requestRender();
  };

  const handleGap = createGapRecoveryHandler({
    loadHistory,
    setConnectionStatus,
  });
  client.onGap = (info) => {
    handleGap(info);
    tui.requestRender();
  };

  updateHeader();
  setConnectionStatus("connecting");
  updateFooter();
  const sigintHandler = () => {
    handleCtrlC();
  };
  const sigtermHandler = () => {
    requestExit();
  };
  process.on("SIGINT", sigintHandler);
  process.on("SIGTERM", sigtermHandler);
  tui.start();
  client.start();
  await new Promise<void>((resolve) => {
    const finish = () => {
      process.removeListener("SIGINT", sigintHandler);
      process.removeListener("SIGTERM", sigtermHandler);
      resolve();
    };
    process.once("exit", finish);
  });
}
