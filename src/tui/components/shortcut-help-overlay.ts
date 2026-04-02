import type { Component } from "@mariozechner/pi-tui";
import { Box, Key, matchesKey, truncateToWidth } from "@mariozechner/pi-tui";
import { renderShortcutHelpLines } from "../shortcut-help.js";
import { theme } from "../theme/theme.js";

export class ShortcutHelpOverlay implements Component {
  private readonly box = new Box(1, 1, (line) => theme.userBg(line));
  private readonly title: string;
  private readonly content: string;
  private readonly onClose: () => void;
  private readonly maxVisibleLines: number;
  private scrollOffset = 0;

  constructor(params: {
    title?: string;
    content: string;
    onClose: () => void;
    maxVisibleLines?: number;
  }) {
    this.title = params.title ?? "Keyboard shortcuts";
    this.content = params.content;
    this.onClose = params.onClose;
    this.maxVisibleLines = Math.max(8, params.maxVisibleLines ?? 18);
  }

  render(width: number): string[] {
    const innerWidth = Math.max(20, width - 4);
    const contentLines = renderShortcutHelpLines(this.content, width);
    const totalLines = contentLines.length;
    const maxOffset = Math.max(0, totalLines - this.maxVisibleLines);
    if (this.scrollOffset > maxOffset) {
      this.scrollOffset = maxOffset;
    }
    const visible = contentLines.slice(this.scrollOffset, this.scrollOffset + this.maxVisibleLines);
    const scrollLabel =
      totalLines > this.maxVisibleLines
        ? `  ${this.scrollOffset + 1}-${Math.min(totalLines, this.scrollOffset + this.maxVisibleLines)}/${totalLines}`
        : "  all shortcuts shown";

    return this.box
      .render(width)
      .concat([
        "",
        truncateToWidth(theme.header(this.title), innerWidth),
        "",
        ...visible.map((line) => truncateToWidth(theme.fg(line), innerWidth)),
        "",
        truncateToWidth(theme.dim(scrollLabel), innerWidth),
        truncateToWidth(
          theme.dim("  Up/Down/PageUp/PageDown to scroll · Esc to close"),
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
    if (matchesKey(data, Key.up)) {
      this.scrollOffset = Math.max(0, this.scrollOffset - 1);
      return;
    }
    if (matchesKey(data, Key.down)) {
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
