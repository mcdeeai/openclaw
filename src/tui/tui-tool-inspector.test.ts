import chalk from "chalk";
import { describe, expect, it } from "vitest";
import { stripAnsi } from "../terminal/ansi.js";
import { ToolInspectorOverlay } from "./components/tool-inspector-overlay.js";
import {
  TOOL_INSPECTOR_NO_SELECTION_HINT,
  createToolInspectorContent,
  resolveToolInspectorSelection,
} from "./tui-tool-inspector.js";

describe("tui tool inspector", () => {
  it("pretty-prints and colorizes JSON input and output", () => {
    const previousLevel = chalk.level;
    chalk.level = 1;
    const content = createToolInspectorContent({
      toolCallId: "tool-1",
      toolName: "bash",
      args: { cmd: "echo hi", retries: 2, dryRun: false },
      result: { ok: true, code: 0, stdout: "hi" },
      status: "done",
      durationMs: 42,
    });

    const rendered = content.lines.map((line) => line.text).join("\n");
    const plain = stripAnsi(rendered);

    expect(plain).toContain("Input");
    expect(plain).toContain('"cmd": "echo hi"');
    expect(plain).toContain('"retries": 2');
    expect(plain).toContain('"dryRun": false');
    expect(plain).toContain("Output");
    expect(plain).toContain('"stdout": "hi"');
    expect(rendered).not.toBe(plain);
    expect(content.subtitle).toBe("duration 42ms");
    chalk.level = previousLevel;
  });

  it("treats parseable string output as pretty JSON and leaves raw text alone otherwise", () => {
    const jsonContent = createToolInspectorContent({
      toolCallId: "tool-json",
      toolName: "fetch",
      args: { url: "https://example.com" },
      result: '{"items":[1,true,"ok"]}',
      status: "done",
    });
    const rawContent = createToolInspectorContent({
      toolCallId: "tool-raw",
      toolName: "exec",
      args: { cmd: "printenv" },
      result: "plain\ntext\noutput",
      status: "failed",
    });

    expect(stripAnsi(jsonContent.lines.map((line) => line.text).join("\n"))).toContain(
      '"items": [',
    );
    expect(stripAnsi(rawContent.lines.map((line) => line.text).join("\n"))).toContain(
      "plain\ntext\noutput",
    );
  });

  it("caps large inspector bodies to 500 lines and reports truncation", () => {
    const longOutput = Array.from({ length: 700 }, (_, index) => `line ${index + 1}`).join("\n");

    const content = createToolInspectorContent({
      toolCallId: "tool-big",
      toolName: "tail",
      args: { path: "huge.log" },
      result: longOutput,
      status: "done",
    });

    expect(content.truncated).toBe(true);
    expect(content.lines).toHaveLength(500);
    expect(content.notice).toContain("showing first 500");
    expect(content.totalLines).toBeGreaterThan(500);
  });

  it("builds overlay content from tool snapshots and resolves the no-selection hint", () => {
    const emptySelection = resolveToolInspectorSelection(null);
    const selected = resolveToolInspectorSelection({
      toolCallId: "tool-2",
      toolName: "read_file",
      args: { path: "src/tui/tui.ts" },
      result: { content: [{ type: "text", text: "hello" }] },
      status: "running",
      startedAt: 10,
      endedAt: 25,
    });

    expect(emptySelection.hint).toBe(TOOL_INSPECTOR_NO_SELECTION_HINT);
    expect(selected.content?.title).toBe("read_file [running]");
    expect(selected.content?.subtitle).toBe("duration 15ms");
  });
});

describe("ToolInspectorOverlay", () => {
  it("renders scrollable tool inspector content and closes on escape", () => {
    let closed = false;
    const overlay = new ToolInspectorOverlay({
      content: createToolInspectorContent({
        toolCallId: "tool-scroll",
        toolName: "bash",
        args: { cmd: "cat file" },
        result: Array.from({ length: 20 }, (_, index) => `line ${index + 1}`).join("\n"),
        status: "done",
      }),
      onClose: () => {
        closed = true;
      },
      maxVisibleLines: 16,
    });

    const first = stripAnsi(overlay.render(80).join("\n"));
    expect(first).toContain("line 1");
    expect(first).not.toContain("line 20");

    overlay.handleInput("j");

    const second = stripAnsi(overlay.render(80).join("\n"));
    expect(second).toContain("line 2");

    overlay.handleInput("\u001b");
    expect(closed).toBe(true);
  });
});
