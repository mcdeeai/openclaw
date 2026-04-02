export function createEditorSubmitHandler(params: {
  editor: {
    setText: (value: string) => void;
    addToHistory: (value: string) => void;
  };
  handleCommand: (value: string) => Promise<void> | void;
  sendMessage: (value: string) => Promise<void> | void;
  handleBangLine: (value: string) => Promise<void> | void;
  showFirstMessageHint?: () => void;
}) {
  let firstMessageHintShown = false;

  return (text: string) => {
    const raw = text;
    const value = raw.trim();
    params.editor.setText("");

    // Keep previous behavior: ignore empty/whitespace-only submissions.
    if (!value) {
      return;
    }

    // Bash mode: only if the very first character is '!' and it's not just '!'.
    // IMPORTANT: use the raw (untrimmed) text so leading spaces do NOT trigger.
    // Per requirement: a lone '!' should be treated as a normal message.
    if (raw.startsWith("!") && raw !== "!") {
      params.editor.addToHistory(raw);
      void params.handleBangLine(raw);
      return;
    }

    // Enable built-in editor prompt history navigation (up/down).
    params.editor.addToHistory(value);

    if (value.startsWith("/")) {
      void params.handleCommand(value);
      return;
    }

    if (!firstMessageHintShown) {
      firstMessageHintShown = true;
      params.showFirstMessageHint?.();
    }

    void params.sendMessage(value);
  };
}

/**
 * @deprecated Use {@link shouldEnablePasteBurstCoalescing} instead.
 */
export function shouldEnableWindowsGitBashPasteFallback(params?: {
  platform?: string;
  env?: NodeJS.ProcessEnv;
}): boolean {
  return shouldEnablePasteBurstCoalescing(params);
}

/**
 * Determine whether the burst coalescer should be active.
 *
 * When a terminal does not use bracketed paste (or when bracketed-paste
 * markers are stripped before reaching the editor), a multiline paste
 * arrives as a burst of rapid single-line submits. The coalescer merges
 * submits that arrive within a short window into one message.
 *
 * On macOS this is enabled unconditionally: even terminals that *do*
 * support bracketed paste (Warp, Kitty, Alacritty, WezTerm) can fall
 * back to rapid-fire submits under certain conditions (e.g. tmux
 * passthrough, terminal multiplexer nesting, or user config that
 * disables bracketed paste). Enabling the coalescer when it isn't
 * strictly needed is harmless — a real single-line submit simply
 * flushes after the window expires (default 80 ms, imperceptible).
 *
 * On Windows the coalescer is needed for Git Bash / MSYS2 / Mintty
 * which never emit bracketed paste markers.
 *
 * On Linux the coalescer is currently off because all common Linux
 * terminals support bracketed paste reliably.
 */
export function shouldEnablePasteBurstCoalescing(params?: {
  platform?: string;
  env?: NodeJS.ProcessEnv;
}): boolean {
  const platform = params?.platform ?? process.platform;
  const env = params?.env ?? process.env;

  // macOS: enable for ALL terminals. The overhead is negligible (one
  // timer per submit) and the alternative — a broken paste experience
  // for any terminal not in an allow-list — is unacceptable.
  if (platform === "darwin") {
    return true;
  }

  // Windows: Git Bash / MSYS2 / Mintty do not support bracketed paste.
  if (platform === "win32") {
    const termProgram = (env.TERM_PROGRAM ?? "").toLowerCase();
    const msystem = (env.MSYSTEM ?? "").toUpperCase();
    const shell = env.SHELL ?? "";
    if (msystem.startsWith("MINGW") || msystem.startsWith("MSYS")) {
      return true;
    }
    if (shell.toLowerCase().includes("bash")) {
      return true;
    }
    return termProgram.includes("mintty");
  }

  return false;
}

/**
 * Create a handler for gateway event-sequence gaps.
 *
 * When the gateway detects a gap in the SSE sequence numbers it means
 * one or more events were lost (e.g. brief network hiccup, server
 * restart). The only safe recovery is to reload history so the TUI
 * state re-syncs with the server's ground truth.
 *
 * To avoid hammering the gateway during flaky connections, reloads are
 * throttled: at most one reload per {@link cooldownMs} (default 2 s).
 */
export function createGapRecoveryHandler(params: {
  loadHistory: () => Promise<void> | void;
  setConnectionStatus: (text: string, ttlMs?: number) => void;
  cooldownMs?: number;
  now?: () => number;
}) {
  const cooldownMs = Math.max(0, params.cooldownMs ?? 2000);
  const now = params.now ?? (() => Date.now());
  let lastRecoveryAt = 0;

  return (info: { expected: number; received: number }) => {
    const gapSize = info.received - info.expected;
    const label = `event gap: missed ${gapSize} event${gapSize !== 1 ? "s" : ""} (seq ${info.expected}–${info.received - 1})`;
    params.setConnectionStatus(label, 5000);

    const ts = now();
    if (ts - lastRecoveryAt < cooldownMs) {
      return;
    }
    lastRecoveryAt = ts;
    void params.loadHistory();
  };
}

export function createSubmitBurstCoalescer(params: {
  submit: (value: string) => void;
  enabled: boolean;
  burstWindowMs?: number;
  now?: () => number;
  setTimer?: typeof setTimeout;
  clearTimer?: typeof clearTimeout;
}) {
  // 80 ms default: long enough to capture a full multiline paste even on
  // slower machines (2017 iMac baseline), short enough that a deliberate
  // rapid double-submit still feels instant. Measured: macOS Terminal.app
  // emits lines ~5-15 ms apart; 80 ms gives comfortable margin for I/O
  // scheduling jitter without adding perceptible latency to normal use.
  const windowMs = Math.max(1, params.burstWindowMs ?? 80);
  const now = params.now ?? (() => Date.now());
  const setTimer = params.setTimer ?? setTimeout;
  const clearTimer = params.clearTimer ?? clearTimeout;
  let pending: string | null = null;
  let pendingAt = 0;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  const clearFlushTimer = () => {
    if (!flushTimer) {
      return;
    }
    clearTimer(flushTimer);
    flushTimer = null;
  };

  const flushPending = () => {
    if (pending === null) {
      return;
    }
    const value = pending;
    pending = null;
    pendingAt = 0;
    clearFlushTimer();
    params.submit(value);
  };

  const scheduleFlush = () => {
    clearFlushTimer();
    flushTimer = setTimer(() => {
      flushPending();
    }, windowMs);
  };

  return (value: string) => {
    if (!params.enabled) {
      params.submit(value);
      return;
    }
    if (value.includes("\n")) {
      flushPending();
      params.submit(value);
      return;
    }
    const ts = now();
    if (pending === null) {
      pending = value;
      pendingAt = ts;
      scheduleFlush();
      return;
    }
    if (ts - pendingAt <= windowMs) {
      pending = `${pending}\n${value}`;
      pendingAt = ts;
      scheduleFlush();
      return;
    }
    flushPending();
    pending = value;
    pendingAt = ts;
    scheduleFlush();
  };
}
