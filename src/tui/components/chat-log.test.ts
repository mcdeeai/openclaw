import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatLog } from "./chat-log.js";

describe("ChatLog", () => {
  it("caps component growth to avoid unbounded render trees", () => {
    const chatLog = new ChatLog(20);
    for (let i = 1; i <= 40; i++) {
      chatLog.addSystem(`system-${i}`);
    }

    expect(chatLog.children.length).toBe(20);
    const rendered = chatLog.render(120).join("\n");
    expect(rendered).toContain("system-40");
    expect(rendered).not.toContain("system-1");
  });

  it("drops stale streaming references when old components are pruned", () => {
    const chatLog = new ChatLog(20);
    chatLog.startAssistant("first", "run-1");
    for (let i = 0; i < 25; i++) {
      chatLog.addSystem(`overflow-${i}`);
    }

    // Should not throw if the original streaming component was pruned.
    chatLog.updateAssistant("recreated", "run-1");

    const rendered = chatLog.render(120).join("\n");
    expect(chatLog.children.length).toBe(20);
    expect(rendered).toContain("recreated");
  });

  it("does not append duplicate assistant components when a run is started twice", () => {
    const chatLog = new ChatLog(40);
    chatLog.startAssistant("first", "run-dup");
    chatLog.startAssistant("second", "run-dup");

    const rendered = chatLog.render(120).join("\n");
    expect(rendered).toContain("second");
    expect(rendered).not.toContain("first");
    expect(chatLog.children.length).toBe(1);
  });

  it("drops stale tool references when old components are pruned", () => {
    const chatLog = new ChatLog(20);
    chatLog.startTool("tool-1", "read_file", { path: "a.txt" });
    for (let i = 0; i < 25; i++) {
      chatLog.addSystem(`overflow-${i}`);
    }

    // Should no-op safely after the tool component is pruned.
    chatLog.updateToolResult("tool-1", { content: [{ type: "text", text: "done" }] });

    expect(chatLog.children.length).toBe(20);
  });

  it("prunes system messages atomically when a non-system entry overflows the log", () => {
    const chatLog = new ChatLog(20);
    for (let i = 1; i <= 20; i++) {
      chatLog.addSystem(`system-${i}`);
    }

    chatLog.addUser("hello");

    const rendered = chatLog.render(120).join("\n");
    expect(rendered).not.toMatch(/\bsystem-1\b/);
    expect(rendered).toMatch(/\bsystem-2\b/);
    expect(rendered).toMatch(/\bsystem-20\b/);
    expect(rendered).toContain("hello");
    expect(chatLog.children.length).toBe(20);
  });

  describe("system notice deduplication", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("collapses consecutive identical system messages within the dedupe window", () => {
      const chatLog = new ChatLog(40, 3000);
      chatLog.addSystem("gateway disconnected");
      chatLog.addSystem("gateway disconnected");
      chatLog.addSystem("gateway disconnected");

      expect(chatLog.children.length).toBe(1);
      const rendered = chatLog.render(120).join("\n");
      expect(rendered).toContain("×3");
      expect(rendered).toContain("gateway disconnected");
    });

    it("allows different messages through without collapsing", () => {
      const chatLog = new ChatLog(40, 3000);
      chatLog.addSystem("gateway disconnected");
      chatLog.addSystem("session switched");
      chatLog.addSystem("gateway disconnected");

      expect(chatLog.children.length).toBe(3);
    });

    it("stops collapsing after the dedupe window expires", () => {
      const chatLog = new ChatLog(40, 3000);
      chatLog.addSystem("gateway disconnected");
      chatLog.addSystem("gateway disconnected");
      expect(chatLog.children.length).toBe(1);

      vi.advanceTimersByTime(3001);

      chatLog.addSystem("gateway disconnected");
      expect(chatLog.children.length).toBe(2);
    });

    it("resets dedupe state on clearAll", () => {
      const chatLog = new ChatLog(40, 3000);
      chatLog.addSystem("gateway disconnected");
      chatLog.addSystem("gateway disconnected");
      expect(chatLog.children.length).toBe(1);

      chatLog.clearAll();
      chatLog.addSystem("gateway disconnected");
      expect(chatLog.children.length).toBe(1);
      const rendered = chatLog.render(120).join("\n");
      expect(rendered).not.toContain("×");
    });

    it("stops collapsing if the deduped node was pruned by overflow", () => {
      // Use maxComponents=20 (minimum enforced) and overflow it
      const chatLog = new ChatLog(20, 3000);
      chatLog.addSystem("gateway disconnected");

      // Push enough to prune the original system node
      for (let i = 0; i < 25; i++) {
        chatLog.addUser(`msg-${i}`);
      }

      // The original node is pruned, so this should be a fresh entry
      chatLog.addSystem("gateway disconnected");
      expect(chatLog.children.length).toBe(20);
      const rendered = chatLog.render(120).join("\n");
      expect(rendered).not.toContain("×");
    });

    it("collapses same system message even with non-system messages between", () => {
      const chatLog = new ChatLog(40, 3000);
      chatLog.addSystem("reconnecting");
      chatLog.startAssistant("hello", "run-1");
      chatLog.addSystem("reconnecting");

      // The dedup collapses the second "reconnecting" into the first — correct
      // behavior for anti-flooding. This keeps assistant replies visually separate.
      expect(chatLog.children.length).toBe(2);
    });

    it("does not collapse different system messages", () => {
      const chatLog = new ChatLog(40, 3000);
      chatLog.addSystem("reconnecting");
      chatLog.addSystem("gateway disconnected");

      expect(chatLog.children.length).toBe(2);
    });

    it("handles high-volume duplicate flood efficiently", () => {
      const chatLog = new ChatLog(40, 3000);
      for (let i = 0; i < 100; i++) {
        chatLog.addSystem("sessions list failed: Error: timeout");
      }

      expect(chatLog.children.length).toBe(1);
      const rendered = chatLog.render(120).join("\n");
      expect(rendered).toContain("×100");
    });
  });

  describe("render stress", () => {
    it("survives 200 tool calls with results without exceeding maxComponents", () => {
      const chatLog = new ChatLog(180);
      for (let i = 0; i < 200; i++) {
        const id = `tool-${i}`;
        chatLog.startTool(id, "read_file", { path: `file-${i}.ts` });
        chatLog.updateToolResult(id, {
          content: [{ type: "text", text: `result for file-${i}` }],
        });
      }

      expect(chatLog.children.length).toBe(180);
      const rendered = chatLog.render(120);
      expect(rendered.length).toBeGreaterThan(0);
    });

    it("renders correctly after 200 tool calls mixed with assistant and system messages", () => {
      const chatLog = new ChatLog(180);
      for (let i = 0; i < 200; i++) {
        const id = `tool-${i}`;
        chatLog.startTool(id, "bash", { cmd: `echo ${i}` });
        chatLog.updateToolResult(id, {
          content: [{ type: "text", text: `output-${i}` }],
        });
        if (i % 10 === 0) {
          chatLog.startAssistant(`thinking step ${i}`, `run-${i}`);
          chatLog.finalizeAssistant(`done step ${i}`, `run-${i}`);
        }
        if (i % 25 === 0) {
          chatLog.addSystem(`checkpoint ${i}`);
        }
      }

      expect(chatLog.children.length).toBe(180);
      const rendered = chatLog.render(120);
      expect(rendered.length).toBeGreaterThan(0);
      // Latest entries should survive; oldest should be pruned
      expect(rendered.join("\n")).toContain("[done]");
      expect(rendered.join("\n")).not.toContain("output-0");
      expect(rendered.join("\n")).not.toContain("output-199");
    });

    it("handles tool result updates after the tool component was pruned", () => {
      const chatLog = new ChatLog(20);
      chatLog.startTool("early-tool", "read_file", { path: "a.txt" });

      for (let i = 0; i < 30; i++) {
        chatLog.addUser(`message-${i}`);
      }

      // Should no-op safely — no throw, no corruption
      chatLog.updateToolResult("early-tool", {
        content: [{ type: "text", text: "late result" }],
      });
      chatLog.updateToolArgs("early-tool", { path: "b.txt" });

      expect(chatLog.children.length).toBe(20);
      const rendered = chatLog.render(120);
      expect(rendered.join("\n")).not.toContain("late result");
    });

    it("renders tool output with very long lines without throwing", () => {
      const chatLog = new ChatLog(40);
      const longLine = "x".repeat(10000);
      chatLog.startTool("long-tool", "bash", { cmd: "cat bigfile" });
      chatLog.updateToolResult("long-tool", {
        content: [{ type: "text", text: longLine }],
      });

      const rendered = chatLog.render(120);
      expect(rendered.length).toBeGreaterThan(0);
    });

    it("renders collapsed tools as one-line summaries by default", () => {
      const chatLog = new ChatLog(40);
      const manyLines = Array.from({ length: 500 }, (_, i) => `line ${i}`).join("\n");
      chatLog.startTool("big-tool", "bash", { cmd: "cat bigfile" });
      chatLog.updateToolResult("big-tool", {
        content: [{ type: "text", text: manyLines }],
      });

      const rendered = chatLog.render(120);
      expect(rendered.length).toBeGreaterThan(0);
      const output = rendered.join("\n");
      expect(output).toContain("[done]");
      expect(output).not.toContain("line 0");
      expect(output).not.toContain("line 499");
      expect(output).not.toContain("cat bigfile");
    });

    it("renders expanded tool output with many lines without throwing", () => {
      const chatLog = new ChatLog(40);
      const manyLines = Array.from({ length: 500 }, (_, i) => `line ${i}`).join("\n");
      chatLog.startTool("big-tool", "bash", { cmd: "cat bigfile" });
      chatLog.updateToolResult("big-tool", {
        content: [{ type: "text", text: manyLines }],
      });
      chatLog.setToolsExpanded(true);

      const rendered = chatLog.render(120);
      expect(rendered.length).toBeGreaterThan(0);
      const output = rendered.join("\n");
      expect(output).toContain("line 499");
    });

    it("toggles an individual tool without expanding its neighbors", () => {
      const chatLog = new ChatLog(40);
      chatLog.startTool("tool-1", "bash", { cmd: "echo first" });
      chatLog.updateToolResult("tool-1", {
        content: [{ type: "text", text: "first output" }],
      });
      chatLog.startTool("tool-2", "bash", { cmd: "echo second" });
      chatLog.updateToolResult("tool-2", {
        content: [{ type: "text", text: "second output" }],
      });

      chatLog.toggleTool("tool-1");

      const output = chatLog.render(120).join("\n");
      expect(output).toContain("first output");
      expect(output).toContain("echo first");
      expect(output).not.toContain("second output");
      expect(output).not.toContain("echo second");
    });

    it("lets global expand and collapse override individual tool state", () => {
      const chatLog = new ChatLog(40);
      chatLog.startTool("tool-1", "bash", { cmd: "echo first" });
      chatLog.updateToolResult("tool-1", {
        content: [{ type: "text", text: "first output" }],
      });
      chatLog.startTool("tool-2", "bash", { cmd: "echo second" });
      chatLog.updateToolResult("tool-2", {
        content: [{ type: "text", text: "second output" }],
      });

      chatLog.toggleTool("tool-1");
      expect(chatLog.render(120).join("\n")).toContain("first output");
      expect(chatLog.render(120).join("\n")).not.toContain("second output");

      chatLog.setToolsExpanded(true);
      let output = chatLog.render(120).join("\n");
      expect(output).toContain("first output");
      expect(output).toContain("second output");

      chatLog.setToolsExpanded(false);
      output = chatLog.render(120).join("\n");
      expect(output).not.toContain("first output");
      expect(output).not.toContain("second output");
      expect(output).toContain("[done]");
    });

    it("cycles tool selection and toggles the selected tool", () => {
      const chatLog = new ChatLog(40);
      chatLog.startTool("tool-1", "bash", { cmd: "echo first" });
      chatLog.updateToolResult("tool-1", {
        content: [{ type: "text", text: "first output" }],
      });
      chatLog.startTool("tool-2", "bash", { cmd: "echo second" });
      chatLog.updateToolResult("tool-2", {
        content: [{ type: "text", text: "second output" }],
      });

      chatLog.selectPreviousTool();
      chatLog.toggleSelectedTool();

      const output = chatLog.render(120).join("\n");
      expect(output).toContain("first output");
      expect(output).not.toContain("second output");
    });

    it("handles rapid streaming assistant updates without growing children", () => {
      const chatLog = new ChatLog(40);
      chatLog.startAssistant("", "run-stream");
      for (let i = 0; i < 500; i++) {
        chatLog.updateAssistant(`token ${i} `, "run-stream");
      }
      chatLog.finalizeAssistant("final output", "run-stream");

      // Only one assistant component should exist for this run
      expect(chatLog.children.length).toBe(1);
      const rendered = chatLog.render(120);
      expect(rendered.join("\n")).toContain("final output");
    });

    it("does not leak toolById entries beyond maxComponents", () => {
      const chatLog = new ChatLog(50);
      for (let i = 0; i < 200; i++) {
        const id = `tool-${i}`;
        chatLog.startTool(id, "read_file", { path: `f${i}.ts` });
        chatLog.updateToolResult(id, {
          content: [{ type: "text", text: "ok" }],
        });
      }

      // After pruning, attempting to update a pruned tool should no-op
      chatLog.updateToolResult("tool-0", {
        content: [{ type: "text", text: "ghost" }],
      });
      const rendered = chatLog.render(120);
      expect(rendered.join("\n")).not.toContain("ghost");
      expect(chatLog.children.length).toBe(50);
    });

    it("clearAll fully resets state after heavy use", () => {
      const chatLog = new ChatLog(40);
      for (let i = 0; i < 100; i++) {
        chatLog.startTool(`t-${i}`, "bash", { cmd: `echo ${i}` });
        chatLog.updateToolResult(`t-${i}`, {
          content: [{ type: "text", text: `out-${i}` }],
        });
      }
      chatLog.startAssistant("mid", "run-mid");
      chatLog.addSystem("notice");
      chatLog.showBtw({ question: "q", text: "a" });

      chatLog.clearAll();

      expect(chatLog.children.length).toBe(0);
      expect(chatLog.hasVisibleBtw()).toBe(false);

      // Should work cleanly after reset
      chatLog.addSystem("fresh");
      chatLog.startAssistant("new", "run-new");
      expect(chatLog.children.length).toBe(2);
    });

    it("returns the selected tool snapshot for inspection", () => {
      const chatLog = new ChatLog(40);
      chatLog.startTool("tool-1", "bash", { cmd: "echo first" }, { startedAt: 10 });
      chatLog.updateToolResult(
        "tool-1",
        {
          content: [{ type: "text", text: "first" }],
        },
        { endedAt: 25 },
      );
      chatLog.startTool("tool-2", "read_file", { path: "src/tui/tui.ts" });

      const selected = chatLog.getSelectedToolExecution();

      expect(selected).toMatchObject({
        toolCallId: "tool-2",
        toolName: "read_file",
        args: { path: "src/tui/tui.ts" },
        status: "running",
      });

      chatLog.selectPreviousTool();

      expect(chatLog.getSelectedToolExecution()).toMatchObject({
        toolCallId: "tool-1",
        status: "done",
        durationMs: 15,
      });
    });
  });

  it("renders BTW inline and removes it when dismissed", () => {
    const chatLog = new ChatLog(40);

    chatLog.addSystem("session agent:main:main");
    chatLog.showBtw({
      question: "what is 17 * 19?",
      text: "323",
    });

    let rendered = chatLog.render(120).join("\n");
    expect(rendered).toContain("BTW: what is 17 * 19?");
    expect(rendered).toContain("323");
    expect(chatLog.hasVisibleBtw()).toBe(true);

    chatLog.dismissBtw();

    rendered = chatLog.render(120).join("\n");
    expect(rendered).not.toContain("BTW: what is 17 * 19?");
    expect(chatLog.hasVisibleBtw()).toBe(false);
  });

  it("searches across user, assistant, tool, and system entries", () => {
    const chatLog = new ChatLog(40);

    chatLog.addSystem("Gateway connected");
    chatLog.addUser("Please find the flaky test");
    chatLog.finalizeAssistant("I found a flaky TUI test", "run-1");
    chatLog.startTool("tool-1", "read_file", { path: "src/tui/tui.test.ts" });
    chatLog.updateToolResult("tool-1", {
      content: [{ type: "text", text: "flaky test details" }],
    });

    const matches = chatLog.search("FLAKY");

    expect(matches.map((match) => match.entryType)).toEqual(["user", "assistant", "tool"]);
  });
});
