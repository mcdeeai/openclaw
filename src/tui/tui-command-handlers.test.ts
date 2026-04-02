import { describe, expect, it, vi } from "vitest";
import type { TuiProjectConfig } from "../config/types.tui.js";
import { createTuiKeybindingResolver } from "./shortcut-bindings.js";
import { createCommandHandlers } from "./tui-command-handlers.js";

type LoadHistoryMock = ReturnType<typeof vi.fn> & (() => Promise<void>);
type SetActivityStatusMock = ReturnType<typeof vi.fn> & ((text: string) => void);
type SetSessionMock = ReturnType<typeof vi.fn> & ((key: string) => Promise<void>);

function createHarness(params?: {
  sendChat?: ReturnType<typeof vi.fn>;
  patchSession?: ReturnType<typeof vi.fn>;
  resetSession?: ReturnType<typeof vi.fn>;
  setSession?: SetSessionMock;
  loadHistory?: LoadHistoryMock;
  refreshSessionInfo?: ReturnType<typeof vi.fn>;
  applySessionInfoFromPatch?: ReturnType<typeof vi.fn>;
  setActivityStatus?: SetActivityStatusMock;
  isConnected?: boolean;
  activeChatRunId?: string | null;
  projects?: TuiProjectConfig[];
}) {
  const sendChat = params?.sendChat ?? vi.fn().mockResolvedValue({ runId: "r1" });
  const patchSession = params?.patchSession ?? vi.fn().mockResolvedValue({});
  const resetSession = params?.resetSession ?? vi.fn().mockResolvedValue({ ok: true });
  const setSession = params?.setSession ?? (vi.fn().mockResolvedValue(undefined) as SetSessionMock);
  const addUser = vi.fn();
  const addSystem = vi.fn();
  const requestRender = vi.fn();
  const openBackgroundStatusOverlay = vi.fn();
  const openChatSearchOverlay = vi.fn();
  const openShortcutHelpOverlay = vi.fn();
  const openCommandPalette = vi.fn();
  const openFileViewerOverlay = vi.fn().mockResolvedValue(undefined);
  const openDiffViewerOverlay = vi.fn().mockResolvedValue(undefined);
  const openToolInspectorOverlay = vi.fn();
  const setWorkingDirectory = vi.fn();
  let lastOverlay: {
    onSelect?: (item: { value: string }) => void;
    onCancel?: () => void;
  } | null = null;
  const openOverlay = vi.fn((component) => {
    lastOverlay = component as typeof lastOverlay;
  });
  const closeOverlay = vi.fn();
  const noteLocalRunId = vi.fn();
  const noteLocalBtwRunId = vi.fn();
  const loadHistory =
    params?.loadHistory ?? (vi.fn().mockResolvedValue(undefined) as LoadHistoryMock);
  const refreshSessionInfo = params?.refreshSessionInfo ?? vi.fn().mockResolvedValue(undefined);
  const applySessionInfoFromPatch = params?.applySessionInfoFromPatch ?? vi.fn();
  const setActivityStatus = params?.setActivityStatus ?? (vi.fn() as SetActivityStatusMock);
  const state = {
    agents: [],
    agentDefaultId: "main",
    currentAgentId: "main",
    currentSessionKey: "agent:main:main",
    activeChatRunId: params?.activeChatRunId ?? null,
    pendingOptimisticUserMessage: false,
    isConnected: params?.isConnected ?? true,
    sessionInfo: {},
    toolsExpanded: false,
    showThinking: false,
  };
  const keybindings = createTuiKeybindingResolver();

  const { handleCommand } = createCommandHandlers({
    client: { sendChat, patchSession, resetSession } as never,
    chatLog: { addUser, addSystem } as never,
    tui: { requestRender } as never,
    opts: {},
    state: state as never,
    deliverDefault: false,
    openOverlay: openOverlay as never,
    closeOverlay,
    refreshSessionInfo: refreshSessionInfo as never,
    loadHistory,
    setSession,
    refreshAgents: vi.fn(),
    abortActive: vi.fn(),
    projects: params?.projects,
    openBackgroundStatusOverlay,
    openChatSearchOverlay,
    openShortcutHelpOverlay,
    openCommandPalette,
    openFileViewerOverlay,
    openDiffViewerOverlay,
    openToolInspectorOverlay,
    setWorkingDirectory,
    setActivityStatus,
    formatSessionKey: vi.fn(),
    applySessionInfoFromPatch: applySessionInfoFromPatch as never,
    noteLocalRunId,
    noteLocalBtwRunId,
    forgetLocalRunId: vi.fn(),
    forgetLocalBtwRunId: vi.fn(),
    requestExit: vi.fn(),
    keybindings,
  });

  return {
    handleCommand,
    sendChat,
    patchSession,
    resetSession,
    setSession,
    addUser,
    addSystem,
    requestRender,
    openBackgroundStatusOverlay,
    openChatSearchOverlay,
    openShortcutHelpOverlay,
    openCommandPalette,
    openFileViewerOverlay,
    openDiffViewerOverlay,
    openToolInspectorOverlay,
    openOverlay,
    closeOverlay,
    lastOverlay: () => lastOverlay,
    setWorkingDirectory,
    loadHistory,
    refreshSessionInfo,
    applySessionInfoFromPatch,
    setActivityStatus,
    noteLocalRunId,
    noteLocalBtwRunId,
    keybindings,
    state,
  };
}

describe("tui command handlers", () => {
  it("renders the sending indicator before chat.send resolves", async () => {
    let resolveSend: (value: { runId: string }) => void = () => {
      throw new Error("sendChat promise resolver was not initialized");
    };
    const sendPromise = new Promise<{ runId: string }>((resolve) => {
      resolveSend = (value) => resolve(value);
    });
    const sendChat = vi.fn(() => sendPromise);
    const setActivityStatus = vi.fn();

    const { handleCommand, requestRender } = createHarness({
      sendChat,
      setActivityStatus,
    });

    const pending = handleCommand("/context");
    await Promise.resolve();

    expect(setActivityStatus).toHaveBeenCalledWith("sending");
    const sendingOrder = setActivityStatus.mock.invocationCallOrder[0] ?? 0;
    const renderOrders = requestRender.mock.invocationCallOrder;
    expect(renderOrders.some((order) => order > sendingOrder)).toBe(true);

    resolveSend({ runId: "r1" });
    await pending;
    expect(setActivityStatus).toHaveBeenCalledWith("waiting");
  });

  it("forwards unknown slash commands to the gateway", async () => {
    const { handleCommand, sendChat, addUser, addSystem, requestRender } = createHarness();

    await handleCommand("/context");

    expect(addSystem).not.toHaveBeenCalled();
    expect(addUser).toHaveBeenCalledWith("/context");
    expect(sendChat).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionKey: "agent:main:main",
        message: "/context",
      }),
    );
    expect(requestRender).toHaveBeenCalled();
  });

  it("opens chat search for /search and aliases, and shows usage for empty queries", async () => {
    const { handleCommand, openChatSearchOverlay, addSystem } = createHarness();

    await handleCommand("/search");
    await handleCommand("/find hello");
    await handleCommand("/grep world");

    expect(addSystem).toHaveBeenCalledWith("usage: /search <query>");
    expect(openChatSearchOverlay).toHaveBeenNthCalledWith(1, "hello");
    expect(openChatSearchOverlay).toHaveBeenNthCalledWith(2, "world");
  });

  it("defers local run binding until gateway events provide a real run id", async () => {
    const { handleCommand, noteLocalRunId, state } = createHarness();

    await handleCommand("/context");

    expect(noteLocalRunId).not.toHaveBeenCalled();
    expect(state.activeChatRunId).toBeNull();
    expect(state.pendingOptimisticUserMessage).toBe(true);
  });

  it("sends /btw without hijacking the active main run", async () => {
    const setActivityStatus = vi.fn();
    const { handleCommand, sendChat, addUser, noteLocalRunId, noteLocalBtwRunId, state } =
      createHarness({
        activeChatRunId: "run-main",
        setActivityStatus,
      });

    await handleCommand("/btw what changed?");

    expect(addUser).not.toHaveBeenCalled();
    expect(noteLocalRunId).not.toHaveBeenCalled();
    expect(noteLocalBtwRunId).toHaveBeenCalledTimes(1);
    expect(state.activeChatRunId).toBe("run-main");
    expect(setActivityStatus).not.toHaveBeenCalledWith("sending");
    expect(setActivityStatus).not.toHaveBeenCalledWith("waiting");
    expect(sendChat).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "/btw what changed?",
      }),
    );
  });

  it("creates unique session for /new and resets shared session for /reset", async () => {
    const loadHistory = vi.fn().mockResolvedValue(undefined);
    const setSessionMock = vi.fn().mockResolvedValue(undefined) as SetSessionMock;
    const { handleCommand, resetSession } = createHarness({
      loadHistory,
      setSession: setSessionMock,
    });

    await handleCommand("/new");
    await handleCommand("/reset");

    // /new creates a unique session key (isolates TUI client) (#39217)
    expect(setSessionMock).toHaveBeenCalledTimes(1);
    expect(setSessionMock).toHaveBeenCalledWith(
      expect.stringMatching(/^tui-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/),
    );
    // /reset still resets the shared session
    expect(resetSession).toHaveBeenCalledTimes(1);
    expect(resetSession).toHaveBeenCalledWith("agent:main:main", "reset");
    expect(loadHistory).toHaveBeenCalledTimes(1); // /reset calls loadHistory directly; /new does so indirectly via setSession
  });

  it("reports send failures and marks activity status as error", async () => {
    const setActivityStatus = vi.fn();
    const { handleCommand, addSystem, state } = createHarness({
      sendChat: vi.fn().mockRejectedValue(new Error("gateway down")),
      setActivityStatus,
    });

    await handleCommand("/context");

    expect(addSystem).toHaveBeenCalledWith("send failed: Error: gateway down");
    expect(setActivityStatus).toHaveBeenLastCalledWith("error");
    expect(state.pendingOptimisticUserMessage).toBe(false);
  });

  it("sanitizes control sequences in /new and /reset failures", async () => {
    const setSession = vi.fn().mockRejectedValue(new Error("\u001b[31mboom\u001b[0m"));
    const resetSession = vi.fn().mockRejectedValue(new Error("\u001b[31mboom\u001b[0m"));
    const { handleCommand, addSystem } = createHarness({
      setSession,
      resetSession,
    });

    await handleCommand("/new");
    await handleCommand("/reset");

    expect(addSystem).toHaveBeenNthCalledWith(1, "new session failed: Error: boom");
    expect(addSystem).toHaveBeenNthCalledWith(2, "reset failed: Error: boom");
  });

  it("reports disconnected status and skips gateway send when offline", async () => {
    const { handleCommand, sendChat, addUser, addSystem, setActivityStatus } = createHarness({
      isConnected: false,
    });

    await handleCommand("/context");

    expect(sendChat).not.toHaveBeenCalled();
    expect(addUser).not.toHaveBeenCalled();
    expect(addSystem).toHaveBeenCalledWith("not connected to gateway — message not sent");
    expect(setActivityStatus).toHaveBeenLastCalledWith("disconnected");
  });

  it("opens the background activity overlay for /jobs", async () => {
    const { handleCommand, openBackgroundStatusOverlay, requestRender } = createHarness();

    await handleCommand("/jobs");

    expect(openBackgroundStatusOverlay).toHaveBeenCalledTimes(1);
    expect(requestRender).toHaveBeenCalled();
  });

  it("opens the keyboard shortcut overlay for /keys aliases", async () => {
    const { handleCommand, openShortcutHelpOverlay, requestRender } = createHarness();

    await handleCommand("/keys");
    await handleCommand("/shortcuts");
    await handleCommand("/help keys");

    expect(openShortcutHelpOverlay).toHaveBeenCalledTimes(3);
    expect(requestRender).toHaveBeenCalled();
  });

  it("opens the command palette for /palette aliases", async () => {
    const { handleCommand, openCommandPalette, requestRender } = createHarness();

    await handleCommand("/palette");
    await handleCommand("/command");

    expect(openCommandPalette).toHaveBeenCalledTimes(2);
    expect(requestRender).toHaveBeenCalled();
  });

  it("opens the file viewer overlay for /view", async () => {
    const { handleCommand, openFileViewerOverlay, requestRender } = createHarness();

    await handleCommand("/view src/tui/tui.ts");

    expect(openFileViewerOverlay).toHaveBeenCalledWith("src/tui/tui.ts");
    expect(requestRender).toHaveBeenCalled();
  });

  it("opens the diff viewer overlay for /diff with and without a path", async () => {
    const { handleCommand, openDiffViewerOverlay, requestRender } = createHarness();

    await handleCommand("/diff");
    await handleCommand("/diff src/tui/tui.ts");

    expect(openDiffViewerOverlay).toHaveBeenNthCalledWith(1, undefined);
    expect(openDiffViewerOverlay).toHaveBeenNthCalledWith(2, "src/tui/tui.ts");
    expect(requestRender).toHaveBeenCalled();
  });

  it("shows a helpful message when /project is used without configured projects", async () => {
    const { handleCommand, addSystem, setWorkingDirectory } = createHarness();

    await handleCommand("/project");

    expect(addSystem).toHaveBeenCalledWith(
      "No projects configured. Add tui.projects to your openclaw config.",
    );
    expect(setWorkingDirectory).not.toHaveBeenCalled();
  });

  it("changes the TUI working directory when a project is selected", async () => {
    const { handleCommand, lastOverlay, setWorkingDirectory, closeOverlay, requestRender } =
      createHarness({
        projects: [
          { name: "ClawRank", path: "/Users/mcdee/Projects/clawrank-v2" },
          { name: "Workspace", path: "/Users/mcdee/.openclaw/workspace" },
        ],
      });

    await handleCommand("/project");

    const overlay = lastOverlay();
    expect(overlay).toBeTruthy();

    overlay?.onSelect?.({ value: "/Users/mcdee/.openclaw/workspace" });
    await Promise.resolve();

    expect(setWorkingDirectory).toHaveBeenCalledWith("/Users/mcdee/.openclaw/workspace");
    expect(closeOverlay).toHaveBeenCalled();
    expect(requestRender).toHaveBeenCalled();
  });

  it("opens the selected tool inspector for /inspect", async () => {
    const { handleCommand, openToolInspectorOverlay, requestRender } = createHarness();

    await handleCommand("/inspect");

    expect(openToolInspectorOverlay).toHaveBeenCalledTimes(1);
    expect(requestRender).toHaveBeenCalled();
  });

  it("supports runtime rebinding for the current session", async () => {
    const { handleCommand, addSystem, keybindings } = createHarness();

    await handleCommand("/rebind helpOverlay ctrl+h");

    expect(keybindings.getBindings().helpOverlay).toBe("ctrl+h");
    expect(addSystem).toHaveBeenCalledWith("rebound helpOverlay to Ctrl+H for this session");
  });

  it("rejects unknown /rebind actions", async () => {
    const { handleCommand, addSystem } = createHarness();

    await handleCommand("/rebind nope ctrl+h");

    expect(addSystem).toHaveBeenCalledWith("unknown keybinding action: nope");
  });

  it("rejects invalid /activation values before patching the session", async () => {
    const { handleCommand, patchSession, addSystem } = createHarness();

    await handleCommand("/activation sometimes");

    expect(patchSession).not.toHaveBeenCalled();
    expect(addSystem).toHaveBeenCalledWith("usage: /activation <mention|always>");
  });

  it("patches the session for valid /activation values", async () => {
    const refreshSessionInfo = vi.fn().mockResolvedValue(undefined);
    const applySessionInfoFromPatch = vi.fn();
    const patchSession = vi.fn().mockResolvedValue({ groupActivation: "always" });
    const { handleCommand, addSystem } = createHarness({
      patchSession,
      refreshSessionInfo,
      applySessionInfoFromPatch,
    });

    await handleCommand("/activation always");

    expect(patchSession).toHaveBeenCalledWith({
      key: "agent:main:main",
      groupActivation: "always",
    });
    expect(addSystem).toHaveBeenCalledWith("activation set to always");
    expect(applySessionInfoFromPatch).toHaveBeenCalledWith({ groupActivation: "always" });
    expect(refreshSessionInfo).toHaveBeenCalledTimes(1);
  });
});
