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
});
