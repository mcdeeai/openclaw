import type { Component } from "@mariozechner/pi-tui";
import { Box, Key, matchesKey, truncateToWidth } from "@mariozechner/pi-tui";
import { theme } from "../theme/theme.js";
import type { ToolInspectorContent } from "../tui-tool-inspector.js";

export class ToolInspectorOverlay implements Component {
  private readonly box = new Box(1, 1, (line) => theme.userBg(line));
  private readonly content: ToolInspectorContent;
  private readonly onClose: () => void;
  private readonly maxVisibleLines: number;
  private scrollOffset = 0;

  constructor(params: {
    content: ToolInspectorContent;
    onClose: () => void;
    maxVisibleLines?: number;
  }) {
    this.content = params.content;
    this.onClose = params.onClose;
    this.maxVisibleLines = Math.max(8, params.maxVisibleLines ?? 18);
  }

  render(width: number): string[] {
    const innerWidth = Math.max(20, width - 4);
    const totalLines = this.content.lines.length;
    const maxOffset = Math.max(0, totalLines - this.maxVisibleLines);
    if (this.scrollOffset > maxOffset) {
      this.scrollOffset = maxOffset;
    }

    const visibleLines = this.content.lines
      .slice(this.scrollOffset, this.scrollOffset + this.maxVisibleLines)
      .map((line) => truncateToWidth(line.text, innerWidth, ""));

    const scrollLabel =
      totalLines > this.maxVisibleLines
        ? `  ${this.scrollOffset + 1}-${Math.min(totalLines, this.scrollOffset + this.maxVisibleLines)}/${totalLines}`
        : "  all lines shown";

    const subtitle = this.content.subtitle
      ? truncateToWidth(theme.dim(this.content.subtitle), innerWidth)
      : "";
    const notice = this.content.notice
      ? truncateToWidth(theme.dim(this.content.notice), innerWidth)
      : "";

    return this.box
      .render(width)
      .concat([
        "",
        truncateToWidth(theme.header(this.content.title), innerWidth),
        ...(subtitle ? [subtitle] : []),
        ...(notice ? ["", notice] : []),
        "",
        ...visibleLines,
        "",
        truncateToWidth(theme.dim(scrollLabel), innerWidth),
        truncateToWidth(
          theme.dim("  Up/Down/j/k/PageUp/PageDown to scroll · Esc to close"),
          innerWidth,
        ),
        "",
      ]);
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape)) {
      this.onClose();
      return;
    }
    if (matchesKey(data, Key.up) || matchesKey(data, "k")) {
      this.scrollOffset = Math.max(0, this.scrollOffset - 1);
      return;
    }
    if (matchesKey(data, Key.down) || matchesKey(data, "j")) {
      this.scrollOffset += 1;
      return;
    }
    if (matchesKey(data, Key.pageUp)) {
      this.scrollOffset = Math.max(0, this.scrollOffset - this.maxVisibleLines + 2);
      return;
    }
    if (matchesKey(data, Key.pageDown)) {
      this.scrollOffset += this.maxVisibleLines - 2;
    }
  }

  invalidate(): void {}
}
