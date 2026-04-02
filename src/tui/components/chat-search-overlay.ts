import type { Component } from "@mariozechner/pi-tui";
import { Box, Key, matchesKey, truncateToWidth } from "@mariozechner/pi-tui";
import { theme } from "../theme/theme.js";
import {
  buildChatSearchSnippet,
  formatChatSearchTimestamp,
  formatChatSearchType,
  type ChatSearchMatch,
} from "../tui-chat-search.js";

function formatHighlightedSnippet(match: ChatSearchMatch, width: number): string {
  const snippet = buildChatSearchSnippet(match.entryText, match.query, Math.max(24, width));
  const text = `${snippet.hasLeadingEllipsis ? "..." : ""}${snippet.prefix}${theme.bold(theme.accent(snippet.match || match.query))}${snippet.suffix}${snippet.hasTrailingEllipsis ? "..." : ""}`;
  return truncateToWidth(text, width, "");
}

function formatMatchLine(
  match: ChatSearchMatch,
  index: number,
  width: number,
  selected: boolean,
): string {
  const type = formatChatSearchType(match.entryType);
  const ts = formatChatSearchTimestamp(match.timestamp);
  const prefix = selected ? theme.accent("›") : theme.dim(" ");
  const label = selected
    ? theme.bold(theme.accent(`${index + 1}. ${type}`))
    : theme.fg(`${index + 1}. ${type}`);
  const meta = theme.dim(ts);
  const head = `${prefix} ${label} · ${meta} `;
  const snippetWidth = Math.max(18, width - 2 - 6 - type.length - ts.length);
  return truncateToWidth(`${head}${formatHighlightedSnippet(match, snippetWidth)}`, width, "");
}

export class ChatSearchOverlay implements Component {
  private readonly box = new Box(1, 1, (line) => theme.userBg(line));
  private readonly query: string;
  private readonly matches: ChatSearchMatch[];
  private readonly onClose: () => void;
  private readonly onSelect: (index: number) => void;
  private readonly onHighlight?: (index: number) => void;
  private readonly maxVisibleLines: number;
  private selectedIndex: number;
  private scrollOffset = 0;

  constructor(params: {
    query: string;
    matches: ChatSearchMatch[];
    selectedIndex: number;
    onClose: () => void;
    onSelect: (index: number) => void;
    onHighlight?: (index: number) => void;
    maxVisibleLines?: number;
  }) {
    this.query = params.query;
    this.matches = params.matches;
    this.selectedIndex = Math.min(
      Math.max(0, params.selectedIndex),
      Math.max(0, params.matches.length - 1),
    );
    this.onClose = params.onClose;
    this.onSelect = params.onSelect;
    this.onHighlight = params.onHighlight;
    this.maxVisibleLines = Math.max(6, params.maxVisibleLines ?? 10);
  }

  private setSelectedIndex(nextIndex: number) {
    if (this.matches.length === 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(nextIndex, this.matches.length - 1));
    if (clamped === this.selectedIndex) {
      return;
    }
    this.selectedIndex = clamped;
    this.onHighlight?.(clamped);
  }

  render(width: number): string[] {
    const innerWidth = Math.max(20, width - 4);
    const maxOffset = Math.max(0, this.matches.length - this.maxVisibleLines);
    if (this.selectedIndex < this.scrollOffset) {
      this.scrollOffset = this.selectedIndex;
    }
    if (this.selectedIndex >= this.scrollOffset + this.maxVisibleLines) {
      this.scrollOffset = this.selectedIndex - this.maxVisibleLines + 1;
    }
    if (this.scrollOffset > maxOffset) {
      this.scrollOffset = maxOffset;
    }

    const visible = this.matches.slice(this.scrollOffset, this.scrollOffset + this.maxVisibleLines);
    const visibleLines = visible.map((match, visibleIndex) =>
      formatMatchLine(
        match,
        this.scrollOffset + visibleIndex,
        innerWidth,
        this.scrollOffset + visibleIndex === this.selectedIndex,
      ),
    );
    const scrollLabel =
      this.matches.length > this.maxVisibleLines
        ? `  ${this.scrollOffset + 1}-${Math.min(this.matches.length, this.scrollOffset + this.maxVisibleLines)}/${this.matches.length}`
        : `  ${this.matches.length} match${this.matches.length === 1 ? "" : "es"}`;

    return this.box
      .render(width)
      .concat([
        "",
        truncateToWidth(theme.header(`Search: ${this.query}`), innerWidth),
        truncateToWidth(
          theme.dim("  Up/Down to navigate · Enter to jump · Esc to close"),
          innerWidth,
        ),
        "",
        ...visibleLines,
        "",
        truncateToWidth(theme.dim(scrollLabel), innerWidth),
        "",
      ]);
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape)) {
      this.onClose();
      return;
    }
    if (matchesKey(data, "enter")) {
      this.onSelect(this.selectedIndex);
      return;
    }
    if (matchesKey(data, Key.up) || matchesKey(data, "k")) {
      this.setSelectedIndex(this.selectedIndex - 1);
      return;
    }
    if (matchesKey(data, Key.down) || matchesKey(data, "j")) {
      this.setSelectedIndex(this.selectedIndex + 1);
      return;
    }
    if (matchesKey(data, Key.pageUp)) {
      this.setSelectedIndex(this.selectedIndex - this.maxVisibleLines + 1);
      return;
    }
    if (matchesKey(data, Key.pageDown)) {
      this.setSelectedIndex(this.selectedIndex + this.maxVisibleLines - 1);
    }
  }

  invalidate(): void {}
}
