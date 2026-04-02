import type { SelectItem } from "@mariozechner/pi-tui";
import { formatRelativeTimestamp } from "../infra/format-time/format-relative.ts";
import { parseAgentSessionKey } from "../routing/session-key.js";
import { createSearchableSelectList } from "./components/selectors.js";
import type { GatewaySessionList } from "./gateway-chat.js";

type SessionSwitcherSession = GatewaySessionList["sessions"][number];

export type SessionSwitcherItem = SelectItem & {
  sessionKey: string;
};

export function formatSessionSwitcherStatus(status?: string): "running" | "done" | "idle" {
  if (status === "running") {
    return "running";
  }
  if (status === "done" || status === "failed" || status === "killed" || status === "timeout") {
    return "done";
  }
  return "idle";
}

export function formatSessionSwitcherPreview(preview?: string, maxChars = 60): string | undefined {
  if (!preview) {
    return undefined;
  }
  const normalized = preview.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return undefined;
  }
  if (normalized.length <= maxChars) {
    return normalized;
  }
  return `${normalized.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

export function buildSessionSwitcherItems(params: {
  sessions: SessionSwitcherSession[];
  formatSessionKey: (key: string) => string;
  agentNames?: Map<string, string>;
}): SessionSwitcherItem[] {
  return params.sessions.map((session) => {
    const parsed = parseAgentSessionKey(session.key);
    const agentId = parsed?.agentId ?? "";
    const agentName = params.agentNames?.get(agentId)?.trim() || agentId || "unknown";
    const title =
      session.derivedTitle?.trim() || session.displayName?.trim() || session.label?.trim();
    const sessionKeyLabel = params.formatSessionKey(session.key);
    const label =
      title && title !== sessionKeyLabel ? `${title} (${sessionKeyLabel})` : sessionKeyLabel;
    const status = formatSessionSwitcherStatus(session.status);
    const updatedAt = typeof session.updatedAt === "number" ? session.updatedAt : undefined;
    const relativeTime = updatedAt
      ? formatRelativeTimestamp(updatedAt, {
          dateFallback: true,
          fallback: "never",
        })
      : "never";
    const preview = formatSessionSwitcherPreview(session.lastMessagePreview);
    const descriptionParts = [agentName, status, relativeTime];
    if (preview) {
      descriptionParts.push(preview);
    }
    return {
      value: session.key,
      sessionKey: session.key,
      label,
      description: descriptionParts.join(" · "),
      searchText: [
        title,
        session.label,
        session.displayName,
        session.derivedTitle,
        sessionKeyLabel,
        session.key,
        agentName,
        agentId,
        session.lastMessagePreview,
        session.sessionId,
        session.subject,
      ]
        .filter(Boolean)
        .join(" "),
    };
  });
}

export function createSessionSwitcherOverlay(params: {
  sessions: SessionSwitcherSession[];
  formatSessionKey: (key: string) => string;
  agentNames?: Map<string, string>;
  maxVisible?: number;
}) {
  return createSearchableSelectList(
    buildSessionSwitcherItems({
      sessions: params.sessions,
      formatSessionKey: params.formatSessionKey,
      agentNames: params.agentNames,
    }),
    params.maxVisible ?? 9,
  );
}
