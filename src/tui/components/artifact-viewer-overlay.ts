import type { Component } from "@mariozechner/pi-tui";
import { Box, Key, matchesKey, truncateToWidth } from "@mariozechner/pi-tui";
import { theme } from "../theme/theme.js";
import {
  colorArtifactText,
  formatArtifactLineNumber,
  type ArtifactViewerContent,
} from "../tui-artifact-viewer.js";

export class ArtifactViewerOverlay implements Component {
  private readonly box = new Box(1, 1, (line) => theme.userBg(line));
  private readonly content: ArtifactViewerContent;
  private readonly onClose: () => void;
  private readonly maxVisibleLines: number;
  private scrollOffset = 0;

  constructor(params: {
    content: ArtifactViewerContent;
    onClose: () => void;
    maxVisibleLines?: number;
  }) {
    this.content = params.content;
    this.onClose = params.onClose;
    this.maxVisibleLines = Math.max(8, params.maxVisibleLines ?? 18);
  }

  render(width: number): string[] {
    const innerWidth = Math.max(20, width - 4);
    const bodyLines = this.content.lines;
    const totalLines = bodyLines.length;
    const maxOffset = Math.max(0, totalLines - this.maxVisibleLines);
    if (this.scrollOffset > maxOffset) {
      this.scrollOffset = maxOffset;
    }

    const visibleLines = bodyLines.slice(
      this.scrollOffset,
      this.scrollOffset + this.maxVisibleLines,
    );
    const gutterWidth = Math.max(2, String(Math.max(this.content.totalLines, 1)).length);
    const renderedLines = visibleLines.map((line) => {
      const gutter = line.lineNumber
        ? theme.dim(formatArtifactLineNumber(line.lineNumber, gutterWidth))
        : "";
      const body = colorArtifactText(line.tone, line.text);
      return truncateToWidth(`${gutter}${body}`, innerWidth, "");
    });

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
        ...renderedLines,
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
