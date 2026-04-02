import { formatRelativeTimestamp } from "../infra/format-time/format-relative.ts";
import { sanitizeRenderableText } from "./tui-formatters.js";

export type ChatSearchEntryType = "assistant" | "btw" | "system" | "tool" | "user";

export type ChatSearchEntry = {
  id: string;
  type: ChatSearchEntryType;
  text: string;
  timestamp: number | null;
};

export type ChatSearchMatch = {
  entryId: string;
  entryType: ChatSearchEntryType;
  entryText: string;
  timestamp: number | null;
  matchIndex: number;
  query: string;
};

export type ChatSearchSnippet = {
  prefix: string;
  match: string;
  suffix: string;
  hasLeadingEllipsis: boolean;
  hasTrailingEllipsis: boolean;
};

const DEFAULT_SNIPPET_CHARS = 72;

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function normalizeChatSearchQuery(query: string): string {
  return query.trim();
}

export function formatChatSearchType(type: ChatSearchEntryType): string {
  return type;
}

export function formatChatSearchTimestamp(timestamp: number | null | undefined): string {
  if (typeof timestamp !== "number" || !Number.isFinite(timestamp) || timestamp <= 0) {
    return "n/a";
  }
  return formatRelativeTimestamp(timestamp, { fallback: "n/a" });
}

export function serializeChatSearchValue(value: unknown): string {
  if (value == null) {
    return "";
  }
  if (typeof value === "string") {
    return sanitizeRenderableText(value);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return sanitizeRenderableText(JSON.stringify(value, null, 2));
  } catch {
    return sanitizeRenderableText(Object.prototype.toString.call(value));
  }
}

export function buildToolSearchText(params: {
  toolName: string;
  args: unknown;
  result?: unknown;
}): string {
  const lines = [params.toolName];
  const argsText = serializeChatSearchValue(params.args).trim();
  if (argsText) {
    lines.push(argsText);
  }
  const resultText = serializeChatSearchValue(params.result).trim();
  if (resultText) {
    lines.push(resultText);
  }
  return lines.join("\n").trim();
}

export function searchChatEntries(
  entries: readonly ChatSearchEntry[],
  query: string,
): ChatSearchMatch[] {
  const normalizedQuery = normalizeChatSearchQuery(query);
  if (!normalizedQuery) {
    return [];
  }
  const needle = normalizedQuery.toLowerCase();
  const matches: ChatSearchMatch[] = [];
  for (const entry of entries) {
    const haystack = entry.text.toLowerCase();
    const matchIndex = haystack.indexOf(needle);
    if (matchIndex < 0) {
      continue;
    }
    matches.push({
      entryId: entry.id,
      entryType: entry.type,
      entryText: entry.text,
      timestamp: entry.timestamp,
      matchIndex,
      query: normalizedQuery,
    });
  }
  return matches;
}

export function buildChatSearchSnippet(
  text: string,
  query: string,
  maxChars = DEFAULT_SNIPPET_CHARS,
): ChatSearchSnippet {
  const collapsed = normalizeWhitespace(text);
  if (!collapsed) {
    return {
      prefix: "",
      match: "",
      suffix: "",
      hasLeadingEllipsis: false,
      hasTrailingEllipsis: false,
    };
  }

  const normalizedQuery = normalizeChatSearchQuery(query);
  const searchText = collapsed.toLowerCase();
  const needle = normalizedQuery.toLowerCase();
  const matchIndex = needle ? searchText.indexOf(needle) : -1;
  if (matchIndex < 0 || !needle) {
    const prefix = collapsed.slice(0, Math.max(0, maxChars)).trim();
    return {
      prefix,
      match: "",
      suffix: "",
      hasLeadingEllipsis: false,
      hasTrailingEllipsis: collapsed.length > prefix.length,
    };
  }

  const safeMaxChars = Math.max(20, maxChars);
  const availableContext = Math.max(0, safeMaxChars - needle.length);
  let start = Math.max(0, matchIndex - Math.floor(availableContext / 2));
  let end = Math.min(collapsed.length, start + safeMaxChars);
  start = Math.max(0, end - safeMaxChars);

  const matchEnd = Math.min(collapsed.length, matchIndex + normalizedQuery.length);
  const prefix = collapsed.slice(start, matchIndex);
  const match = collapsed.slice(matchIndex, matchEnd);
  const suffix = collapsed.slice(matchEnd, end);

  return {
    prefix,
    match,
    suffix,
    hasLeadingEllipsis: start > 0,
    hasTrailingEllipsis: end < collapsed.length,
  };
}

export function cycleChatSearchIndex(
  currentIndex: number,
  total: number,
  direction: 1 | -1,
): number {
  if (total <= 0) {
    return -1;
  }
  const start = currentIndex >= 0 ? currentIndex : direction === 1 ? -1 : 0;
  return (start + direction + total) % total;
}
