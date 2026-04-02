import { basename } from "node:path";
import { DEFAULT_PROVIDER } from "../agents/defaults.js";
import { buildModelAliasIndex, modelKey, parseModelRef } from "../agents/model-selection.js";
import type { OpenClawConfig } from "../config/config.js";
import { parseAgentSessionKey } from "../routing/session-key.js";

const DEFAULT_SESSION_LABEL_MAX = 28;

const COMMON_MODEL_ALIASES: Record<string, string> = {
  "claude-opus-4-5": "opus",
  "claude-opus-4-6": "opus",
  "claude-sonnet-4-5": "sonnet",
  "claude-sonnet-4-6": "sonnet",
  "gpt-5.4": "gpt-5.4",
};

function cleanLabel(value?: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function formatTuiSessionKeyLabel(key: string): string {
  if (key === "global" || key === "unknown") {
    return key;
  }
  const parsed = parseAgentSessionKey(key);
  return parsed?.rest ?? key;
}

export function truncateTuiHeaderLabel(
  value: string,
  maxLength = DEFAULT_SESSION_LABEL_MAX,
): string {
  const normalizedMax = Math.max(8, Math.floor(maxLength));
  if (value.length <= normalizedMax) {
    return value;
  }
  return `${value.slice(0, normalizedMax - 3)}...`;
}

export function resolveTuiModelLabel(params: {
  cfg?: OpenClawConfig;
  provider?: string | null;
  model?: string | null;
}): string {
  const model = cleanLabel(params.model);
  if (!model) {
    return "unknown";
  }

  const provider = cleanLabel(params.provider);
  const parsed = parseModelRef(model, provider ?? DEFAULT_PROVIDER, {
    allowPluginNormalization: false,
  });
  const resolvedProvider = parsed?.provider ?? provider;
  const resolvedModel = parsed?.model ?? model;
  const resolvedKey = resolvedProvider ? modelKey(resolvedProvider, resolvedModel) : undefined;

  if (params.cfg && resolvedKey) {
    const aliases = buildModelAliasIndex({
      cfg: params.cfg,
      defaultProvider: DEFAULT_PROVIDER,
      allowPluginNormalization: false,
    }).byKey.get(resolvedKey);
    const alias = aliases?.find((entry) => cleanLabel(entry));
    if (alias) {
      return alias;
    }
  }

  const rawSegments = resolvedModel.split("/").filter(Boolean);
  const shortModel = rawSegments.at(-1) ?? resolvedModel;
  return COMMON_MODEL_ALIASES[shortModel.toLowerCase()] ?? shortModel;
}

export function formatTuiHeader(params: {
  cfg?: OpenClawConfig;
  agentId: string;
  agentName?: string | null;
  sessionKey: string;
  currentWorkingDirectory?: string | null;
  currentProjectName?: string | null;
  sessionDisplayName?: string | null;
  modelProvider?: string | null;
  model?: string | null;
  sessionCount?: number | null;
  thinkingLevel?: string | null;
  maxSessionLabelLength?: number;
}): string {
  const agentLabel = cleanLabel(params.agentName) ?? cleanLabel(params.agentId) ?? "unknown";
  const sessionLabel = truncateTuiHeaderLabel(
    cleanLabel(params.sessionDisplayName) ?? formatTuiSessionKeyLabel(params.sessionKey),
    params.maxSessionLabelLength,
  );
  const workingDirectory = cleanLabel(params.currentWorkingDirectory);
  const projectLabel =
    cleanLabel(params.currentProjectName) ??
    (workingDirectory ? basename(workingDirectory) || workingDirectory : undefined);
  const modelLabel = resolveTuiModelLabel({
    cfg: params.cfg,
    provider: params.modelProvider,
    model: params.model,
  });

  const parts = [
    "openclaw tui",
    `agent ${agentLabel}`,
    projectLabel ? `project ${projectLabel}` : null,
    `model ${modelLabel}`,
    `session ${sessionLabel}`,
  ].filter(Boolean) as string[];

  if (typeof params.sessionCount === "number" && Number.isFinite(params.sessionCount)) {
    const normalizedCount = Math.max(0, Math.floor(params.sessionCount));
    parts.push(`[${normalizedCount} ${normalizedCount === 1 ? "session" : "sessions"}]`);
  }

  const thinkingLabel = cleanLabel(params.thinkingLevel);
  if (thinkingLabel && thinkingLabel !== "off") {
    parts.push(`[thinking: ${thinkingLabel}]`);
  }

  return parts.join(" | ");
}
