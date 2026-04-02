import { describe, expect, it } from "vitest";
import {
  BACKGROUND_RECENT_COMPLETION_WINDOW_MS,
  formatBackgroundStatusIndicator,
  formatBackgroundStatusOverlay,
  summarizeBackgroundStatus,
} from "./tui-background-status.js";

describe("tui-background-status", () => {
  it("computes counts for active subagents, cron failures, and recent completions", () => {
    const now = 1_700_000_000_000;
    const summary = summarizeBackgroundStatus({
      now,
      sessions: [
        {
          key: "agent:main:subagent:running-1",
          displayName: "Indexer",
          status: "running",
          startedAt: now - 120_000,
        },
        {
          key: "agent:main:subagent:done-1",
          displayName: "Fix follow-up",
          status: "done",
          endedAt: now - 180_000,
        },
        {
          key: "agent:main:main",
          displayName: "Main",
          status: "running",
          startedAt: now - 120_000,
        },
        {
          key: "agent:main:subagent:stale-done",
          displayName: "Old completion",
          status: "failed",
          endedAt: now - BACKGROUND_RECENT_COMPLETION_WINDOW_MS - 1,
        },
      ],
      cronJobs: [
        {
          id: "cron-1",
          name: "Nightly cleanup",
          enabled: true,
          state: {
            consecutiveErrors: 2,
            lastError: "HTTP 500",
          },
        },
        {
          id: "cron-2",
          name: "Healthy job",
          enabled: true,
          state: {
            consecutiveErrors: 0,
          },
        },
      ],
    });

    expect(summary.activeSubagents).toHaveLength(1);
    expect(summary.cronFailures).toHaveLength(1);
    expect(summary.recentCompletions).toHaveLength(1);
    expect(summary.activeSubagents[0]?.label).toBe("Indexer");
    expect(summary.cronFailures[0]?.detail).toContain("2 consecutive errors");
    expect(summary.recentCompletions[0]?.label).toBe("Fix follow-up");
  });

  it("renders an empty status string when everything is healthy", () => {
    const label = formatBackgroundStatusIndicator({
      activeSubagents: [],
      cronFailures: [],
      recentCompletions: [],
    });

    expect(label).toBe("");
  });

  it("renders the combined footer status string in operator-friendly order", () => {
    const label = formatBackgroundStatusIndicator({
      activeSubagents: [{ id: "a", label: "A", detail: "running 1m" }],
      cronFailures: [
        { id: "c1", label: "Nightly", detail: "2 consecutive errors" },
        { id: "c2", label: "Hourly", detail: "1 consecutive error" },
      ],
      recentCompletions: [{ id: "d", label: "Done", detail: "done 2m ago" }],
    });

    expect(label).toBe("↻ 1 agent running | ⏱ 2 cron errors | ✓ 1 recent completion");
  });

  it("formats a readable overlay list", () => {
    const text = formatBackgroundStatusOverlay({
      activeSubagents: [{ id: "a", label: "Indexer", detail: "running 2m" }],
      cronFailures: [{ id: "c", label: "Nightly cleanup", detail: "3 consecutive errors" }],
      recentCompletions: [{ id: "d", label: "Fix follow-up", detail: "done 1m ago" }],
    });

    expect(text).toContain("## Active subagents");
    expect(text).toContain("- Indexer: running 2m");
    expect(text).toContain("## Cron failures");
    expect(text).toContain("- Nightly cleanup: 3 consecutive errors");
    expect(text).toContain("## Recent completions");
    expect(text).toContain("_Press Esc to close._");
  });
});
