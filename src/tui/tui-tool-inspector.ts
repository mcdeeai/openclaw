import { theme } from "./theme/theme.js";
import { ARTIFACT_VIEWER_MAX_LINES, type ArtifactViewerLine } from "./tui-artifact-viewer.js";

export const TOOL_INSPECTOR_NO_SELECTION_HINT =
  "Select a tool first with Tab, then press i or /inspect";

export type ToolExecutionStatus = "running" | "done" | "failed";

export type ToolExecutionSnapshot = {
  toolCallId: string;
  toolName: string;
  args: unknown;
  result?: unknown;
  status: ToolExecutionStatus;
  startedAt?: number;
  endedAt?: number;
  durationMs?: number;
};

export type ToolInspectorContent = {
  title: string;
  subtitle?: string;
  lines: ArtifactViewerLine[];
  totalLines: number;
  truncated: boolean;
  notice?: string;
};

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function colorizeJsonLine(line: string): string {
  return line.replace(
    /^( *)(?:"([^"\\]*(?:\\.[^"\\]*)*)"(:\s)?)?("(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\btrue\b|\bfalse\b|\bnull\b)?([,[\]{}])?$/,
    (_match, indent: string, key?: string, separator?: string, value?: string, suffix?: string) => {
      let rendered = indent;
      if (typeof key === "string") {
        rendered += theme.accent(`"${key}"`);
      }
      if (separator) {
        rendered += separator;
      }
      if (typeof value === "string") {
        if (value.startsWith('"')) {
          rendered += theme.success(value);
        } else if (value === "true" || value === "false") {
          rendered += theme.accentSoft(value);
        } else if (value === "null") {
          rendered += theme.dim(value);
        } else {
          rendered += theme.accentSoft(value);
        }
      }
      if (suffix) {
        rendered += suffix;
      }
      return rendered;
    },
  );
}

function stringifyJson(value: unknown): string | null {
  try {
    const encoded = JSON.stringify(value, null, 2);
    return typeof encoded === "string" ? encoded : null;
  } catch {
    return null;
  }
}

function formatJsonSection(value: unknown): string[] {
  const json = stringifyJson(value);
  if (json !== null) {
    return json.split("\n").map((line) => colorizeJsonLine(line));
  }
  return [String(value)];
}

function formatOutputSection(result: unknown): string[] {
  if (result === undefined) {
    return ["(no output)"];
  }
  if (typeof result === "string") {
    try {
      const parsed = JSON.parse(result);
      const json = stringifyJson(parsed);
      if (json !== null) {
        return json.split("\n").map((line) => colorizeJsonLine(line));
      }
    } catch {
      return result.split("\n");
    }
    return result.split("\n");
  }
  return formatJsonSection(result);
}

function buildTimingLabel(snapshot: ToolExecutionSnapshot): string | undefined {
  const explicitDuration = asFiniteNumber(snapshot.durationMs);
  const derivedDuration =
    explicitDuration ??
    (() => {
      const startedAt = asFiniteNumber(snapshot.startedAt);
      const endedAt = asFiniteNumber(snapshot.endedAt);
      if (startedAt === undefined || endedAt === undefined) {
        return undefined;
      }
      return Math.max(0, endedAt - startedAt);
    })();
  if (derivedDuration === undefined) {
    return undefined;
  }
  if (derivedDuration < 1_000) {
    return `${derivedDuration}ms`;
  }
  const seconds = derivedDuration / 1_000;
  return `${seconds.toFixed(seconds >= 10 ? 1 : 2).replace(/\.0$/, "")}s`;
}

function toInspectorLines(
  inputLines: string[],
  outputLines: string[],
): Pick<ToolInspectorContent, "lines" | "totalLines" | "truncated" | "notice"> {
  const body: ArtifactViewerLine[] = [
    { text: theme.bold("Input"), tone: "plain" },
    ...inputLines.map((line) => ({ text: line, tone: "plain" as const })),
    { text: "", tone: "plain" },
    { text: theme.dim("=".repeat(24)), tone: "plain" },
    { text: "", tone: "plain" },
    { text: theme.bold("Output"), tone: "plain" },
    ...outputLines.map((line) => ({ text: line, tone: "plain" as const })),
  ];

  const totalLines = body.length;
  const truncated = totalLines > ARTIFACT_VIEWER_MAX_LINES;
  return {
    lines: truncated ? body.slice(0, ARTIFACT_VIEWER_MAX_LINES) : body,
    totalLines,
    truncated,
    notice: truncated
      ? `[truncated - showing first ${ARTIFACT_VIEWER_MAX_LINES} of ${totalLines} lines]`
      : undefined,
  };
}

export function createToolInspectorContent(snapshot: ToolExecutionSnapshot): ToolInspectorContent {
  const timingLabel = buildTimingLabel(snapshot);
  const inputLines = formatJsonSection(snapshot.args);
  const outputLines = formatOutputSection(snapshot.result);
  return {
    title: `${snapshot.toolName} [${snapshot.status}]`,
    subtitle: timingLabel ? `duration ${timingLabel}` : undefined,
    ...toInspectorLines(inputLines, outputLines),
  };
}

export function resolveToolInspectorSelection(snapshot: ToolExecutionSnapshot | null): {
  content?: ToolInspectorContent;
  hint?: string;
} {
  if (!snapshot) {
    return { hint: TOOL_INSPECTOR_NO_SELECTION_HINT };
  }
  return { content: createToolInspectorContent(snapshot) };
}
