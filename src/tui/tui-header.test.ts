import { describe, expect, it } from "vitest";
import type { OpenClawConfig } from "../config/config.js";
import {
  formatTuiHeader,
  formatTuiSessionKeyLabel,
  resolveTuiModelLabel,
  truncateTuiHeaderLabel,
} from "./tui-header.js";

describe("tui-header", () => {
  it("formats a compact operator header with agent, model, session count, and thinking", () => {
    const text = formatTuiHeader({
      agentId: "main",
      agentName: "Paco",
      sessionKey: "agent:main:incident-ops",
      currentProjectName: "Workspace",
      modelProvider: "anthropic",
      model: "claude-opus-4-6",
      sessionCount: 3,
      thinkingLevel: "high",
    });

    expect(text).toBe(
      "openclaw tui | agent Paco | project Workspace | model opus | session incident-ops | [3 sessions] | [thinking: high]",
    );
  });

  it("prefers configured aliases for model display", () => {
    const cfg: OpenClawConfig = {
      agents: {
        defaults: {
          models: {
            "anthropic/claude-opus-4-6": { alias: "Primary" },
          },
        },
      },
    };

    expect(
      resolveTuiModelLabel({
        cfg,
        provider: "anthropic",
        model: "claude-opus-4-6",
      }),
    ).toBe("Primary");
  });

  it("falls back to common aliases from nested provider/model refs", () => {
    expect(
      resolveTuiModelLabel({
        provider: "openrouter",
        model: "anthropic/claude-sonnet-4-6",
      }),
    ).toBe("sonnet");
  });

  it("truncates long session labels to keep the header on one line", () => {
    expect(truncateTuiHeaderLabel("release-train-follow-up-session", 16)).toBe("release-train...");

    const text = formatTuiHeader({
      agentId: "main",
      agentName: "Paco",
      sessionKey: "agent:main:release-train-follow-up-session",
      sessionDisplayName: "release-train-follow-up-session",
      modelProvider: "openai",
      model: "gpt-5.4",
      maxSessionLabelLength: 16,
    });

    expect(text).toContain("session release-train...");
  });

  it("formats canonical agent session keys down to the operator-facing session label", () => {
    expect(formatTuiSessionKeyLabel("agent:main:workspace-a")).toBe("workspace-a");
    expect(formatTuiSessionKeyLabel("global")).toBe("global");
  });

  it("falls back to the cwd basename when no active project is set", () => {
    const text = formatTuiHeader({
      agentId: "main",
      sessionKey: "agent:main:main",
      currentWorkingDirectory: "/Users/mcdee/Projects/openclaw-operator-audit",
      modelProvider: "openai",
      model: "gpt-5.4",
    });

    expect(text).toContain("project openclaw-operator-audit");
  });
});
