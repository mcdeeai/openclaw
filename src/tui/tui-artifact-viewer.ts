import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import chalk from "chalk";
import { stripAnsi } from "../terminal/ansi.js";
import { theme } from "./theme/theme.js";

export const ARTIFACT_VIEWER_MAX_LINES = 500;
const MAX_DIFF_ERROR_CHARS = 4_000;

const CODE_EXTENSIONS = new Set([
  ".c",
  ".cc",
  ".cpp",
  ".css",
  ".go",
  ".h",
  ".html",
  ".java",
  ".js",
  ".json",
  ".jsx",
  ".mjs",
  ".mts",
  ".py",
  ".rb",
  ".rs",
  ".sh",
  ".sql",
  ".swift",
  ".toml",
  ".ts",
  ".tsx",
  ".vue",
  ".xml",
  ".yaml",
  ".yml",
]);

export type ArtifactViewerTone =
  | "plain"
  | "code"
  | "notice"
  | "diffAddition"
  | "diffDeletion"
  | "diffContext"
  | "diffMeta";

export type ArtifactViewerLine = {
  text: string;
  tone: ArtifactViewerTone;
  lineNumber?: number;
};

export type ArtifactViewerContent = {
  title: string;
  subtitle?: string;
  lines: ArtifactViewerLine[];
  totalLines: number;
  truncated: boolean;
  notice?: string;
};

type SpawnLike = typeof spawn;

function stripControlCharacters(text: string): string {
  let sanitized = "";
  for (const char of text) {
    const code = char.charCodeAt(0);
    const isAsciiControl = code <= 0x1f && code !== 0x09 && code !== 0x0a && code !== 0x0d;
    const isC1Control = code >= 0x7f && code <= 0x9f;
    if (!isAsciiControl && !isC1Control) {
      sanitized += char;
    }
  }
  return sanitized;
}

export function sanitizeArtifactLine(text: string): string {
  if (!text) {
    return "";
  }
  const sanitized = stripControlCharacters(stripAnsi(text)).replace(/\t/g, "  ");
  if (sanitized.includes("\0")) {
    return "[binary data omitted]";
  }
  return sanitized;
}

export function resolveViewerPath(cwd: string, inputPath: string): string {
  return resolve(cwd, inputPath.trim());
}

function isWithinDirectory(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === "" || (!rel.startsWith("..") && !rel.includes(`..${sep}`));
}

function toDisplayPath(cwd: string, filePath: string): string {
  if (isWithinDirectory(cwd, filePath)) {
    const rel = relative(cwd, filePath);
    return rel || ".";
  }
  return filePath;
}

function toGitPathspec(cwd: string, filePath: string): string {
  if (isWithinDirectory(cwd, filePath)) {
    const rel = relative(cwd, filePath);
    return rel || ".";
  }
  return filePath;
}

export function detectArtifactTone(
  filePath: string,
): Extract<ArtifactViewerTone, "plain" | "code"> {
  const lower = filePath.toLowerCase();
  const lastDot = lower.lastIndexOf(".");
  if (lastDot < 0) {
    return "plain";
  }
  return CODE_EXTENSIONS.has(lower.slice(lastDot)) ? "code" : "plain";
}

export function formatArtifactLineNumber(lineNumber: number, gutterWidth: number): string {
  return `${String(lineNumber).padStart(Math.max(1, gutterWidth))} | `;
}

export function classifyDiffLine(
  line: string,
): Extract<ArtifactViewerTone, "diffAddition" | "diffDeletion" | "diffContext" | "diffMeta"> {
  if (
    line.startsWith("diff --git") ||
    line.startsWith("index ") ||
    line.startsWith("@@") ||
    line.startsWith("--- ") ||
    line.startsWith("+++ ")
  ) {
    return "diffMeta";
  }
  if (line.startsWith("+")) {
    return "diffAddition";
  }
  if (line.startsWith("-")) {
    return "diffDeletion";
  }
  return "diffContext";
}

export function colorArtifactText(tone: ArtifactViewerTone, text: string): string {
  switch (tone) {
    case "code":
      return theme.toolOutput(text);
    case "notice":
      return theme.dim(text);
    case "diffAddition":
      return theme.success(text);
    case "diffDeletion":
      return theme.error(text);
    case "diffContext":
      return theme.dim(text);
    case "diffMeta":
      return theme.accent(text);
    case "plain":
    default:
      return theme.fg(text);
  }
}

async function collectPreviewLines(params: {
  input: NodeJS.ReadableStream;
  toneForLine: (line: string, lineNumber: number) => ArtifactViewerTone;
  maxLines?: number;
}): Promise<Pick<ArtifactViewerContent, "lines" | "totalLines" | "truncated" | "notice">> {
  const maxLines = Math.max(1, params.maxLines ?? ARTIFACT_VIEWER_MAX_LINES);
  const lines: ArtifactViewerLine[] = [];
  let totalLines = 0;

  const reader = createInterface({
    input: params.input,
    crlfDelay: Number.POSITIVE_INFINITY,
  });

  for await (const rawLine of reader) {
    totalLines += 1;
    if (lines.length >= maxLines) {
      continue;
    }
    lines.push({
      lineNumber: totalLines,
      text: sanitizeArtifactLine(rawLine),
      tone: params.toneForLine(rawLine, totalLines),
    });
  }

  const truncated = totalLines > maxLines;
  return {
    lines,
    totalLines,
    truncated,
    notice: truncated
      ? `[truncated - showing first ${maxLines} of ${totalLines} lines]`
      : undefined,
  };
}

export async function readArtifactFile(params: {
  cwd: string;
  inputPath: string;
  maxLines?: number;
}): Promise<ArtifactViewerContent> {
  const resolvedPath = resolveViewerPath(params.cwd, params.inputPath);
  const info = await stat(resolvedPath);
  if (!info.isFile()) {
    throw new Error(`not a file: ${toDisplayPath(params.cwd, resolvedPath)}`);
  }

  const tone = detectArtifactTone(resolvedPath);
  const stream = createReadStream(resolvedPath, { encoding: "utf8" });
  try {
    const preview = await collectPreviewLines({
      input: stream,
      maxLines: params.maxLines,
      toneForLine: () => tone,
    });

    return {
      title: "File viewer",
      subtitle: toDisplayPath(params.cwd, resolvedPath),
      ...preview,
    };
  } finally {
    stream.destroy();
  }
}

export async function readGitDiff(params: {
  cwd: string;
  inputPath?: string;
  maxLines?: number;
  spawnCommand?: SpawnLike;
}): Promise<ArtifactViewerContent> {
  const spawnCommand = params.spawnCommand ?? spawn;
  const args = ["diff", "HEAD"];
  let subtitle = "git diff HEAD";

  if (params.inputPath) {
    const resolvedPath = resolveViewerPath(params.cwd, params.inputPath);
    const pathspec = toGitPathspec(params.cwd, resolvedPath);
    args.push("--", pathspec);
    subtitle = `git diff HEAD -- ${pathspec}`;
  }

  const child = spawnCommand("git", args, {
    cwd: params.cwd,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stderr = "";
  child.stderr.on("data", (chunk: Buffer | string) => {
    const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
    const combined = stderr + text;
    stderr =
      combined.length > MAX_DIFF_ERROR_CHARS ? combined.slice(-MAX_DIFF_ERROR_CHARS) : combined;
  });

  const previewPromise = collectPreviewLines({
    input: child.stdout,
    maxLines: params.maxLines,
    toneForLine: (line) => classifyDiffLine(line),
  });

  const exitCode = await new Promise<number>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 0));
  });

  const preview = await previewPromise;
  if (exitCode !== 0) {
    throw new Error(sanitizeArtifactLine(stderr.trim() || `git diff exited with code ${exitCode}`));
  }

  if (preview.lines.length === 0) {
    preview.lines.push({
      text: "No changes in git diff HEAD.",
      tone: "notice",
    });
  }

  return {
    title: "Diff viewer",
    subtitle,
    ...preview,
  };
}

export function hasAssignedBinding(sequence: string): boolean {
  return sequence.trim().length > 0;
}

export function formatUnassignedBindingDisplay(): string {
  return chalk.dim("Unassigned");
}
