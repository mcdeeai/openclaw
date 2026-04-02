import { describe, expect, it, vi } from "vitest";
import { createSubmitHarness } from "./tui-submit-test-helpers.js";
import {
  createGapRecoveryHandler,
  createSubmitBurstCoalescer,
  shouldEnablePasteBurstCoalescing,
  shouldEnableWindowsGitBashPasteFallback,
} from "./tui-submit.js";

describe("createEditorSubmitHandler", () => {
  it("routes lines starting with ! to handleBangLine", () => {
    const { handleCommand, sendMessage, handleBangLine, onSubmit } = createSubmitHarness();

    onSubmit("!ls");

    expect(handleBangLine).toHaveBeenCalledTimes(1);
    expect(handleBangLine).toHaveBeenCalledWith("!ls");
    expect(sendMessage).not.toHaveBeenCalled();
    expect(handleCommand).not.toHaveBeenCalled();
  });

  it("treats a lone ! as a normal message", () => {
    const { sendMessage, handleBangLine, onSubmit } = createSubmitHarness();

    onSubmit("!");

    expect(handleBangLine).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith("!");
  });

  it("does not treat leading whitespace before ! as a bang command", () => {
    const { editor, sendMessage, handleBangLine, onSubmit } = createSubmitHarness();

    onSubmit("  !ls");

    expect(handleBangLine).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledWith("!ls");
    expect(editor.addToHistory).toHaveBeenCalledWith("!ls");
  });

  it("trims normal messages before sending and adding to history", () => {
    const { editor, sendMessage, onSubmit } = createSubmitHarness();

    onSubmit("  hello  ");

    expect(sendMessage).toHaveBeenCalledWith("hello");
    expect(editor.addToHistory).toHaveBeenCalledWith("hello");
  });

  it("preserves internal newlines for multiline messages", () => {
    const { editor, handleCommand, sendMessage, handleBangLine, onSubmit } = createSubmitHarness();

    onSubmit("Line 1\nLine 2\nLine 3");

    expect(sendMessage).toHaveBeenCalledWith("Line 1\nLine 2\nLine 3");
    expect(editor.addToHistory).toHaveBeenCalledWith("Line 1\nLine 2\nLine 3");
    expect(handleCommand).not.toHaveBeenCalled();
    expect(handleBangLine).not.toHaveBeenCalled();
  });

  it("shows the first-message hint once, then suppresses it", () => {
    const { showFirstMessageHint, onSubmit } = createSubmitHarness();

    onSubmit("hello");
    onSubmit("again");
    onSubmit("/status");

    expect(showFirstMessageHint).toHaveBeenCalledTimes(1);
  });
});

describe("createSubmitBurstCoalescer", () => {
  it("coalesces rapid single-line submits into one multiline submit when enabled", () => {
    vi.useFakeTimers();
    const submit = vi.fn();
    let now = 1_000;
    const onSubmit = createSubmitBurstCoalescer({
      submit,
      enabled: true,
      burstWindowMs: 80,
      now: () => now,
    });

    onSubmit("Line 1");
    now += 10;
    onSubmit("Line 2");
    now += 10;
    onSubmit("Line 3");

    expect(submit).not.toHaveBeenCalled();

    vi.advanceTimersByTime(80);

    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith("Line 1\nLine 2\nLine 3");
    vi.useRealTimers();
  });

  it("passes through immediately when disabled", () => {
    const submit = vi.fn();
    const onSubmit = createSubmitBurstCoalescer({
      submit,
      enabled: false,
    });

    onSubmit("Line 1");
    onSubmit("Line 2");

    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenNthCalledWith(1, "Line 1");
    expect(submit).toHaveBeenNthCalledWith(2, "Line 2");
  });

  it("flushes pending before passing multiline submit through", () => {
    vi.useFakeTimers();
    const submit = vi.fn();
    let now = 1_000;
    const onSubmit = createSubmitBurstCoalescer({
      submit,
      enabled: true,
      burstWindowMs: 80,
      now: () => now,
    });

    onSubmit("single line");
    now += 5;
    onSubmit("multi\nline\npaste");

    // First call: the flushed pending single line
    // Second call: the multiline paste passed through directly
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenNthCalledWith(1, "single line");
    expect(submit).toHaveBeenNthCalledWith(2, "multi\nline\npaste");
    vi.useRealTimers();
  });

  it("treats submits outside the burst window as separate messages", () => {
    vi.useFakeTimers();
    const submit = vi.fn();
    let now = 1_000;
    const onSubmit = createSubmitBurstCoalescer({
      submit,
      enabled: true,
      burstWindowMs: 80,
      now: () => now,
    });

    onSubmit("first");
    now += 200; // well outside the 80ms window
    onSubmit("second");

    // "first" should have been flushed before "second" was accepted
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith("first");

    vi.advanceTimersByTime(80);

    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenNthCalledWith(2, "second");
    vi.useRealTimers();
  });

  it("uses 80ms default burst window", () => {
    vi.useFakeTimers();
    const submit = vi.fn();
    let now = 1_000;
    // No burstWindowMs passed — should default to 80
    const onSubmit = createSubmitBurstCoalescer({
      submit,
      enabled: true,
      now: () => now,
    });

    onSubmit("Line 1");
    now += 70; // within 80ms
    onSubmit("Line 2");

    expect(submit).not.toHaveBeenCalled();

    vi.advanceTimersByTime(80);

    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith("Line 1\nLine 2");
    vi.useRealTimers();
  });
});

describe("shouldEnablePasteBurstCoalescing", () => {
  // --- macOS: enabled for ALL terminals ---

  it("enables on macOS with no TERM_PROGRAM set", () => {
    expect(
      shouldEnablePasteBurstCoalescing({
        platform: "darwin",
        env: {} as NodeJS.ProcessEnv,
      }),
    ).toBe(true);
  });

  it("enables on macOS Terminal.app", () => {
    expect(
      shouldEnablePasteBurstCoalescing({
        platform: "darwin",
        env: { TERM_PROGRAM: "Apple_Terminal" } as NodeJS.ProcessEnv,
      }),
    ).toBe(true);
  });

  it("enables on macOS iTerm", () => {
    expect(
      shouldEnablePasteBurstCoalescing({
        platform: "darwin",
        env: { TERM_PROGRAM: "iTerm.app" } as NodeJS.ProcessEnv,
      }),
    ).toBe(true);
  });

  it("enables on macOS Warp", () => {
    expect(
      shouldEnablePasteBurstCoalescing({
        platform: "darwin",
        env: { TERM_PROGRAM: "WarpTerminal" } as NodeJS.ProcessEnv,
      }),
    ).toBe(true);
  });

  it("enables on macOS Alacritty", () => {
    expect(
      shouldEnablePasteBurstCoalescing({
        platform: "darwin",
        env: { TERM_PROGRAM: "alacritty" } as NodeJS.ProcessEnv,
      }),
    ).toBe(true);
  });

  it("enables on macOS Kitty", () => {
    expect(
      shouldEnablePasteBurstCoalescing({
        platform: "darwin",
        env: { TERM_PROGRAM: "kitty" } as NodeJS.ProcessEnv,
      }),
    ).toBe(true);
  });

  it("enables on macOS WezTerm", () => {
    expect(
      shouldEnablePasteBurstCoalescing({
        platform: "darwin",
        env: { TERM_PROGRAM: "WezTerm" } as NodeJS.ProcessEnv,
      }),
    ).toBe(true);
  });

  // --- Windows: selective ---

  it("enables on Windows Git Bash (MSYS2)", () => {
    expect(
      shouldEnablePasteBurstCoalescing({
        platform: "win32",
        env: { MSYSTEM: "MINGW64" } as NodeJS.ProcessEnv,
      }),
    ).toBe(true);
  });

  it("enables on Windows Mintty", () => {
    expect(
      shouldEnablePasteBurstCoalescing({
        platform: "win32",
        env: { TERM_PROGRAM: "mintty" } as NodeJS.ProcessEnv,
      }),
    ).toBe(true);
  });

  it("disables on Windows with no Git Bash indicators", () => {
    expect(
      shouldEnablePasteBurstCoalescing({
        platform: "win32",
        env: {} as NodeJS.ProcessEnv,
      }),
    ).toBe(false);
  });

  // --- Linux: disabled ---

  it("disables on Linux", () => {
    expect(
      shouldEnablePasteBurstCoalescing({
        platform: "linux",
        env: {} as NodeJS.ProcessEnv,
      }),
    ).toBe(false);
  });

  it("disables on Linux even with MSYSTEM set", () => {
    expect(
      shouldEnablePasteBurstCoalescing({
        platform: "linux",
        env: { MSYSTEM: "MINGW64" } as NodeJS.ProcessEnv,
      }),
    ).toBe(false);
  });
});

describe("shouldEnableWindowsGitBashPasteFallback (deprecated)", () => {
  it("delegates to shouldEnablePasteBurstCoalescing", () => {
    // Verify the deprecated function returns the same result
    expect(
      shouldEnableWindowsGitBashPasteFallback({
        platform: "darwin",
        env: {} as NodeJS.ProcessEnv,
      }),
    ).toBe(true);

    expect(
      shouldEnableWindowsGitBashPasteFallback({
        platform: "linux",
        env: {} as NodeJS.ProcessEnv,
      }),
    ).toBe(false);
  });
});

describe("createGapRecoveryHandler", () => {
  it("reloads history on first gap", () => {
    const loadHistory = vi.fn();
    const setConnectionStatus = vi.fn();
    const handler = createGapRecoveryHandler({
      loadHistory,
      setConnectionStatus,
      now: () => 10_000,
    });

    handler({ expected: 5, received: 8 });

    expect(loadHistory).toHaveBeenCalledTimes(1);
    expect(setConnectionStatus).toHaveBeenCalledWith("event gap: missed 3 events (seq 5–7)", 5000);
  });

  it("throttles reloads within the cooldown window", () => {
    const loadHistory = vi.fn();
    const setConnectionStatus = vi.fn();
    let now = 10_000;
    const handler = createGapRecoveryHandler({
      loadHistory,
      setConnectionStatus,
      cooldownMs: 2000,
      now: () => now,
    });

    handler({ expected: 5, received: 8 });
    expect(loadHistory).toHaveBeenCalledTimes(1);

    // Second gap 500ms later — within cooldown, should NOT reload
    now += 500;
    handler({ expected: 10, received: 12 });
    expect(loadHistory).toHaveBeenCalledTimes(1);
    // But status message should still update
    expect(setConnectionStatus).toHaveBeenCalledTimes(2);
  });

  it("allows reload after cooldown expires", () => {
    const loadHistory = vi.fn();
    const setConnectionStatus = vi.fn();
    let now = 10_000;
    const handler = createGapRecoveryHandler({
      loadHistory,
      setConnectionStatus,
      cooldownMs: 2000,
      now: () => now,
    });

    handler({ expected: 5, received: 8 });
    expect(loadHistory).toHaveBeenCalledTimes(1);

    // Third gap 2500ms later — past cooldown, should reload
    now += 2500;
    handler({ expected: 15, received: 17 });
    expect(loadHistory).toHaveBeenCalledTimes(2);
  });

  it("formats single-event gap correctly", () => {
    const loadHistory = vi.fn();
    const setConnectionStatus = vi.fn();
    const handler = createGapRecoveryHandler({
      loadHistory,
      setConnectionStatus,
      now: () => 10_000,
    });

    handler({ expected: 5, received: 6 });

    expect(setConnectionStatus).toHaveBeenCalledWith("event gap: missed 1 event (seq 5–5)", 5000);
  });
});
