type BackgroundSessionLike = {
  key: string;
  displayName?: string;
  spawnedBy?: string;
  parentSessionKey?: string;
  subagentRole?: string;
  status?: string;
  startedAt?: number | null;
  endedAt?: number | null;
  updatedAt?: number | null;
  runtimeMs?: number | null;
};

type BackgroundCronJobLike = {
  id: string;
  name: string;
  enabled?: boolean;
  state?: {
    consecutiveErrors?: number;
    lastError?: string;
    lastRunAtMs?: number;
    runningAtMs?: number;
  };
};

export type BackgroundStatusItem = {
  id: string;
  label: string;
  detail: string;
};

export type BackgroundStatusSnapshot = {
  activeSubagents: BackgroundStatusItem[];
  cronFailures: BackgroundStatusItem[];
  recentCompletions: BackgroundStatusItem[];
};

export const BACKGROUND_RECENT_COMPLETION_WINDOW_MS = 15 * 60_000;

function pluralize(count: number, singular: string, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function formatAge(ms: number) {
  if (ms < 60_000) {
    return "<1m";
  }
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  if (hours < 24) {
    return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

function isBackgroundSession(session: BackgroundSessionLike) {
  return (
    session.key.startsWith("acp:") ||
    session.key.includes(":subagent:") ||
    typeof session.spawnedBy === "string" ||
    typeof session.parentSessionKey === "string" ||
    session.subagentRole === "orchestrator" ||
    session.subagentRole === "leaf"
  );
}

function isTerminalBackgroundStatus(status?: string) {
  if (!status) {
    return false;
  }
  return status !== "running" && status !== "queued";
}

function formatSessionLabel(session: BackgroundSessionLike) {
  return session.displayName?.trim() || session.key;
}

export function summarizeBackgroundStatus(params: {
  sessions: BackgroundSessionLike[];
  cronJobs: BackgroundCronJobLike[];
  now?: number;
  recentCompletionWindowMs?: number;
}): BackgroundStatusSnapshot {
  const now = params.now ?? Date.now();
  const recentCompletionWindowMs = Math.max(
    60_000,
    params.recentCompletionWindowMs ?? BACKGROUND_RECENT_COMPLETION_WINDOW_MS,
  );

  const activeSubagents = params.sessions
    .filter((session) => isBackgroundSession(session) && session.status === "running")
    .map((session) => {
      const startedAt =
        typeof session.startedAt === "number" ? session.startedAt : (session.updatedAt ?? now);
      return {
        id: session.key,
        label: formatSessionLabel(session),
        detail: `running ${formatAge(Math.max(0, now - startedAt))}`,
      } satisfies BackgroundStatusItem;
    });

  const cronFailures = params.cronJobs
    .filter((job) => job.enabled !== false && (job.state?.consecutiveErrors ?? 0) > 0)
    .map((job) => ({
      id: job.id,
      label: job.name,
      detail: `${pluralize(job.state?.consecutiveErrors ?? 0, "consecutive error")}${job.state?.lastError ? ` — ${job.state.lastError}` : ""}`,
    }));

  const recentCompletions = params.sessions
    .filter((session) => isBackgroundSession(session) && isTerminalBackgroundStatus(session.status))
    .filter((session) => {
      const endedAt =
        typeof session.endedAt === "number" ? session.endedAt : (session.updatedAt ?? null);
      return typeof endedAt === "number" && now - endedAt <= recentCompletionWindowMs;
    })
    .map((session) => {
      const endedAt =
        typeof session.endedAt === "number" ? session.endedAt : (session.updatedAt ?? now);
      return {
        id: session.key,
        label: formatSessionLabel(session),
        detail: `${session.status ?? "done"} ${formatAge(Math.max(0, now - endedAt))} ago`,
      } satisfies BackgroundStatusItem;
    });

  return {
    activeSubagents,
    cronFailures,
    recentCompletions,
  };
}

export function formatBackgroundStatusIndicator(summary: BackgroundStatusSnapshot): string {
  const parts: string[] = [];
  if (summary.activeSubagents.length > 0) {
    parts.push(`↻ ${pluralize(summary.activeSubagents.length, "agent running")}`);
  }
  if (summary.cronFailures.length > 0) {
    parts.push(`⏱ ${pluralize(summary.cronFailures.length, "cron error")}`);
  }
  if (summary.recentCompletions.length > 0) {
    parts.push(`✓ ${pluralize(summary.recentCompletions.length, "recent completion")}`);
  }
  return parts.join(" | ");
}

export function formatBackgroundStatusOverlay(summary: BackgroundStatusSnapshot): string {
  const lines: string[] = [];

  const sections: Array<{ title: string; items: BackgroundStatusItem[] }> = [
    { title: "Active subagents", items: summary.activeSubagents },
    { title: "Cron failures", items: summary.cronFailures },
    { title: "Recent completions", items: summary.recentCompletions },
  ];

  const visibleSections = sections.filter((section) => section.items.length > 0);
  if (visibleSections.length === 0) {
    lines.push("No background activity.");
    return lines.join("\n");
  }

  for (const section of visibleSections) {
    lines.push(`## ${section.title}`);
    for (const item of section.items) {
      lines.push(`- ${item.label}: ${item.detail}`);
    }
    lines.push("");
  }

  lines.push("_Press Esc to close._");
  return lines.join("\n");
}
