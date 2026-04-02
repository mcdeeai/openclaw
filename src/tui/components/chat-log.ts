import type { Component } from "@mariozechner/pi-tui";
import { Container, Spacer, Text } from "@mariozechner/pi-tui";
import { theme } from "../theme/theme.js";
import {
  buildToolSearchText,
  searchChatEntries,
  type ChatSearchEntry,
  type ChatSearchMatch,
  type ChatSearchEntryType,
} from "../tui-chat-search.js";
import type { ToolExecutionSnapshot, ToolExecutionStatus } from "../tui-tool-inspector.js";
import { AssistantMessageComponent } from "./assistant-message.js";
import { BtwInlineMessage } from "./btw-inline-message.js";
import { ToolExecutionComponent } from "./tool-execution.js";
import { UserMessageComponent } from "./user-message.js";

type ToolExecutionMeta = {
  startedAt?: number;
  endedAt?: number;
  durationMs?: number;
  timestamp?: number;
};

export class ChatLog extends Container {
  private readonly maxComponents: number;
  private toolById = new Map<string, ToolExecutionComponent>();
  private toolSnapshots = new Map<string, ToolExecutionSnapshot>();
  private toolOrder: string[] = [];
  private streamingRuns = new Map<string, AssistantMessageComponent>();
  private btwMessage: BtwInlineMessage | null = null;
  private toolsExpanded = false;
  private selectedToolId: string | null = null;

  private lastSystemText = "";
  private lastSystemTime = 0;
  private lastSystemRepeatCount = 0;
  private lastSystemNode: Container | null = null;
  private readonly systemDedupeWindowMs: number;
  private nextSearchEntryId = 0;
  private searchEntries: ChatSearchEntry[] = [];
  private searchEntryByComponent = new Map<Component, ChatSearchEntry>();
  private assistantSearchEntryByRunId = new Map<string, ChatSearchEntry>();
  private toolSearchEntryById = new Map<string, ChatSearchEntry>();
  private btwSearchEntry: ChatSearchEntry | null = null;

  constructor(maxComponents = 180, systemDedupeWindowMs = 3000) {
    super();
    this.maxComponents = Math.max(20, Math.floor(maxComponents));
    this.systemDedupeWindowMs = systemDedupeWindowMs;
  }

  private createSearchEntry(
    component: Component,
    type: ChatSearchEntryType,
    text: string,
    timestamp?: number,
  ): ChatSearchEntry {
    const entry: ChatSearchEntry = {
      id: `search-entry-${this.nextSearchEntryId++}`,
      type,
      text,
      timestamp: typeof timestamp === "number" ? timestamp : Date.now(),
    };
    this.searchEntries.push(entry);
    this.searchEntryByComponent.set(component, entry);
    return entry;
  }

  private updateSearchEntry(
    component: Component,
    params: {
      type: ChatSearchEntryType;
      text: string;
      timestamp?: number;
    },
  ): ChatSearchEntry {
    const existing = this.searchEntryByComponent.get(component);
    if (existing) {
      existing.type = params.type;
      existing.text = params.text;
      if (typeof params.timestamp === "number") {
        existing.timestamp = params.timestamp;
      }
      return existing;
    }
    return this.createSearchEntry(component, params.type, params.text, params.timestamp);
  }

  private removeSearchEntry(component: Component) {
    const entry = this.searchEntryByComponent.get(component);
    if (!entry) {
      return;
    }
    this.searchEntryByComponent.delete(component);
    this.searchEntries = this.searchEntries.filter((candidate) => candidate !== entry);
    for (const [runId, candidate] of this.assistantSearchEntryByRunId.entries()) {
      if (candidate === entry) {
        this.assistantSearchEntryByRunId.delete(runId);
      }
    }
    for (const [toolId, candidate] of this.toolSearchEntryById.entries()) {
      if (candidate === entry) {
        this.toolSearchEntryById.delete(toolId);
      }
    }
    if (this.btwSearchEntry === entry) {
      this.btwSearchEntry = null;
    }
  }

  private dropComponentReferences(component: Component) {
    for (const [toolId, tool] of this.toolById.entries()) {
      if (tool === component) {
        this.toolById.delete(toolId);
        this.toolSnapshots.delete(toolId);
        this.toolOrder = this.toolOrder.filter((id) => id !== toolId);
        if (this.selectedToolId === toolId) {
          this.selectedToolId = null;
        }
      }
    }
    for (const [runId, message] of this.streamingRuns.entries()) {
      if (message === component) {
        this.streamingRuns.delete(runId);
      }
    }
    if (this.btwMessage === component) {
      this.btwMessage = null;
    }
    if (this.lastSystemNode === component) {
      this.lastSystemNode = null;
    }
    this.removeSearchEntry(component);
    this.syncSelectedTool();
  }

  private pruneOverflow() {
    while (this.children.length > this.maxComponents) {
      const oldest = this.children[0];
      if (!oldest) {
        return;
      }
      this.removeChild(oldest);
      this.dropComponentReferences(oldest);
    }
  }

  private append(component: Component) {
    this.addChild(component);
    this.pruneOverflow();
  }

  clearAll() {
    this.clear();
    this.toolById.clear();
    this.toolSnapshots.clear();
    this.toolOrder = [];
    this.streamingRuns.clear();
    this.btwMessage = null;
    this.selectedToolId = null;
    this.lastSystemText = "";
    this.lastSystemTime = 0;
    this.lastSystemRepeatCount = 0;
    this.lastSystemNode = null;
    this.nextSearchEntryId = 0;
    this.searchEntries = [];
    this.searchEntryByComponent.clear();
    this.assistantSearchEntryByRunId.clear();
    this.toolSearchEntryById.clear();
    this.btwSearchEntry = null;
  }

  private createSystemMessage(text: string): Container {
    const entry = new Container();
    entry.addChild(new Spacer(1));
    entry.addChild(new Text(theme.system(text), 1, 0));
    return entry;
  }

  addSystem(text: string, timestamp?: number) {
    const now = Date.now();
    const isDuplicate =
      text === this.lastSystemText &&
      now - this.lastSystemTime < this.systemDedupeWindowMs &&
      this.lastSystemNode !== null;

    if (isDuplicate) {
      this.lastSystemRepeatCount++;
      this.lastSystemTime = now;
      const label = theme.system(`${text} (×${this.lastSystemRepeatCount + 1})`);
      const node = this.lastSystemNode!;
      node.clear();
      node.addChild(new Spacer(1));
      node.addChild(new Text(label, 1, 0));
      this.updateSearchEntry(node, {
        type: "system",
        text,
        timestamp,
      });
      return;
    }

    this.lastSystemText = text;
    this.lastSystemTime = now;
    this.lastSystemRepeatCount = 0;
    const node = this.createSystemMessage(text);
    this.lastSystemNode = node;
    this.append(node);
    this.updateSearchEntry(node, {
      type: "system",
      text,
      timestamp,
    });
  }

  addUser(text: string, timestamp?: number) {
    const component = new UserMessageComponent(text);
    this.append(component);
    this.updateSearchEntry(component, {
      type: "user",
      text,
      timestamp,
    });
  }

  private resolveRunId(runId?: string) {
    return runId ?? "default";
  }

  startAssistant(text: string, runId?: string, timestamp?: number) {
    const effectiveRunId = this.resolveRunId(runId);
    const existing = this.streamingRuns.get(effectiveRunId);
    if (existing) {
      existing.setText(text);
      const searchEntry = this.updateSearchEntry(existing, {
        type: "assistant",
        text,
        timestamp,
      });
      this.assistantSearchEntryByRunId.set(effectiveRunId, searchEntry);
      return existing;
    }
    const component = new AssistantMessageComponent(text);
    this.streamingRuns.set(effectiveRunId, component);
    this.append(component);
    const searchEntry = this.updateSearchEntry(component, {
      type: "assistant",
      text,
      timestamp,
    });
    this.assistantSearchEntryByRunId.set(effectiveRunId, searchEntry);
    return component;
  }

  updateAssistant(text: string, runId?: string, timestamp?: number) {
    const effectiveRunId = this.resolveRunId(runId);
    const existing = this.streamingRuns.get(effectiveRunId);
    if (!existing) {
      this.startAssistant(text, runId, timestamp);
      return;
    }
    existing.setText(text);
    const searchEntry = this.updateSearchEntry(existing, {
      type: "assistant",
      text,
      timestamp,
    });
    this.assistantSearchEntryByRunId.set(effectiveRunId, searchEntry);
  }

  finalizeAssistant(text: string, runId?: string, timestamp?: number) {
    const effectiveRunId = this.resolveRunId(runId);
    const existing = this.streamingRuns.get(effectiveRunId);
    if (existing) {
      existing.setText(text);
      this.streamingRuns.delete(effectiveRunId);
      const searchEntry = this.updateSearchEntry(existing, {
        type: "assistant",
        text,
        timestamp,
      });
      this.assistantSearchEntryByRunId.set(effectiveRunId, searchEntry);
      this.assistantSearchEntryByRunId.delete(effectiveRunId);
      return;
    }
    const component = new AssistantMessageComponent(text);
    this.append(component);
    this.updateSearchEntry(component, {
      type: "assistant",
      text,
      timestamp,
    });
  }

  dropAssistant(runId?: string) {
    const effectiveRunId = this.resolveRunId(runId);
    const existing = this.streamingRuns.get(effectiveRunId);
    if (!existing) {
      return;
    }
    this.removeChild(existing);
    this.streamingRuns.delete(effectiveRunId);
    this.removeSearchEntry(existing);
  }

  showBtw(params: { question: string; text: string; isError?: boolean; timestamp?: number }) {
    if (this.btwMessage) {
      this.btwMessage.setResult(params);
      if (this.children[this.children.length - 1] !== this.btwMessage) {
        this.removeChild(this.btwMessage);
        this.append(this.btwMessage);
      }
      this.btwSearchEntry = this.updateSearchEntry(this.btwMessage, {
        type: "btw",
        text: `${params.question}\n${params.text}`,
        timestamp: params.timestamp,
      });
      return this.btwMessage;
    }
    const component = new BtwInlineMessage(params);
    this.btwMessage = component;
    this.append(component);
    this.btwSearchEntry = this.updateSearchEntry(component, {
      type: "btw",
      text: `${params.question}\n${params.text}`,
      timestamp: params.timestamp,
    });
    return component;
  }

  dismissBtw() {
    if (!this.btwMessage) {
      return;
    }
    this.removeSearchEntry(this.btwMessage);
    this.removeChild(this.btwMessage);
    this.btwMessage = null;
  }

  hasVisibleBtw() {
    return this.btwMessage !== null;
  }

  startTool(toolCallId: string, toolName: string, args: unknown, meta?: ToolExecutionMeta) {
    const existing = this.toolById.get(toolCallId);
    if (existing) {
      existing.setArgs(args);
      this.updateToolSnapshot(toolCallId, {
        toolName,
        args,
        status: "running",
        ...meta,
      });
      const searchEntry = this.updateSearchEntry(existing, {
        type: "tool",
        text: buildToolSearchText({ toolName, args }),
        timestamp: meta?.timestamp,
      });
      this.toolSearchEntryById.set(toolCallId, searchEntry);
      return existing;
    }
    const component = new ToolExecutionComponent(toolName, args);
    component.setExpanded(this.toolsExpanded);
    this.toolById.set(toolCallId, component);
    this.toolSnapshots.set(toolCallId, {
      toolCallId,
      toolName,
      args,
      status: "running",
      ...meta,
    });
    this.toolOrder.push(toolCallId);
    this.append(component);
    this.setSelectedTool(toolCallId);
    const searchEntry = this.updateSearchEntry(component, {
      type: "tool",
      text: buildToolSearchText({ toolName, args }),
      timestamp: meta?.timestamp,
    });
    this.toolSearchEntryById.set(toolCallId, searchEntry);
    return component;
  }

  updateToolArgs(toolCallId: string, args: unknown) {
    const existing = this.toolById.get(toolCallId);
    if (!existing) {
      return;
    }
    existing.setArgs(args);
    this.updateToolSnapshot(toolCallId, { args });
    const snapshot = this.toolSnapshots.get(toolCallId);
    if (snapshot) {
      const searchEntry = this.updateSearchEntry(existing, {
        type: "tool",
        text: buildToolSearchText({
          toolName: snapshot.toolName,
          args,
          result: snapshot.result,
        }),
      });
      this.toolSearchEntryById.set(toolCallId, searchEntry);
    }
  }

  updateToolResult(
    toolCallId: string,
    result: unknown,
    opts?: { isError?: boolean; partial?: boolean } & ToolExecutionMeta,
  ) {
    const existing = this.toolById.get(toolCallId);
    if (!existing) {
      return;
    }
    if (opts?.partial) {
      existing.setPartialResult(result as Record<string, unknown>);
      this.updateToolSnapshot(toolCallId, {
        result,
        status: "running",
        ...opts,
      });
      const snapshot = this.toolSnapshots.get(toolCallId);
      if (snapshot) {
        const searchEntry = this.updateSearchEntry(existing, {
          type: "tool",
          text: buildToolSearchText({
            toolName: snapshot.toolName,
            args: snapshot.args,
            result,
          }),
          timestamp: opts?.timestamp,
        });
        this.toolSearchEntryById.set(toolCallId, searchEntry);
      }
      return;
    }
    existing.setResult(result as Record<string, unknown>, {
      isError: opts?.isError,
    });
    this.updateToolSnapshot(toolCallId, {
      result,
      status: opts?.isError ? "failed" : "done",
      ...opts,
    });
    const snapshot = this.toolSnapshots.get(toolCallId);
    if (snapshot) {
      const searchEntry = this.updateSearchEntry(existing, {
        type: "tool",
        text: buildToolSearchText({
          toolName: snapshot.toolName,
          args: snapshot.args,
          result,
        }),
        timestamp: opts?.timestamp,
      });
      this.toolSearchEntryById.set(toolCallId, searchEntry);
    }
  }

  setToolsExpanded(expanded: boolean) {
    this.toolsExpanded = expanded;
    for (const tool of this.toolById.values()) {
      tool.setExpanded(expanded);
    }
  }

  hasTools() {
    return this.toolOrder.length > 0;
  }

  selectNextTool() {
    return this.selectTool(1);
  }

  selectPreviousTool() {
    return this.selectTool(-1);
  }

  toggleSelectedTool() {
    const toolId = this.selectedToolId ?? this.toolOrder[this.toolOrder.length - 1];
    if (!toolId) {
      return null;
    }
    return this.toggleTool(toolId);
  }

  getSelectedToolExecution(): ToolExecutionSnapshot | null {
    const toolId = this.selectedToolId ?? this.toolOrder[this.toolOrder.length - 1];
    if (!toolId) {
      return null;
    }
    return this.toolSnapshots.get(toolId) ?? null;
  }

  toggleTool(toolCallId: string) {
    const tool = this.toolById.get(toolCallId);
    if (!tool) {
      return null;
    }
    const nextExpanded = !tool.isExpanded();
    tool.setExpanded(nextExpanded);
    this.setSelectedTool(toolCallId);
    return { expanded: nextExpanded };
  }

  private selectTool(direction: 1 | -1) {
    if (this.toolOrder.length === 0) {
      return null;
    }
    const currentIndex = this.selectedToolId ? this.toolOrder.indexOf(this.selectedToolId) : -1;
    const startIndex = currentIndex >= 0 ? currentIndex : this.toolOrder.length - 1;
    const nextIndex = (startIndex + direction + this.toolOrder.length) % this.toolOrder.length;
    const nextToolId = this.toolOrder[nextIndex];
    if (!nextToolId) {
      return null;
    }
    this.setSelectedTool(nextToolId);
    return { toolCallId: nextToolId };
  }

  private setSelectedTool(toolCallId: string | null) {
    if (this.selectedToolId === toolCallId) {
      return;
    }
    const previous = this.selectedToolId ? this.toolById.get(this.selectedToolId) : null;
    previous?.setSelected(false);
    this.selectedToolId = toolCallId;
    const next = toolCallId ? this.toolById.get(toolCallId) : null;
    next?.setSelected(true);
  }

  private syncSelectedTool() {
    if (this.selectedToolId && this.toolById.has(this.selectedToolId)) {
      this.setSelectedTool(this.selectedToolId);
      return;
    }
    const fallbackToolId = this.toolOrder[this.toolOrder.length - 1] ?? null;
    this.setSelectedTool(fallbackToolId);
  }

  private updateToolSnapshot(
    toolCallId: string,
    update: Partial<Omit<ToolExecutionSnapshot, "toolCallId">> & ToolExecutionMeta,
  ) {
    const current = this.toolSnapshots.get(toolCallId);
    if (!current) {
      return;
    }
    const nextStatus = update.status ?? current.status ?? ("running" satisfies ToolExecutionStatus);
    const nextStartedAt = update.startedAt ?? current.startedAt;
    const nextEndedAt = update.endedAt ?? current.endedAt;
    const nextDurationMs =
      update.durationMs ??
      current.durationMs ??
      (typeof nextStartedAt === "number" && typeof nextEndedAt === "number"
        ? Math.max(0, nextEndedAt - nextStartedAt)
        : undefined);
    this.toolSnapshots.set(toolCallId, {
      ...current,
      ...update,
      status: nextStatus,
      startedAt: nextStartedAt,
      endedAt: nextEndedAt,
      durationMs: nextDurationMs,
    });
  }

  search(query: string): ChatSearchMatch[] {
    return searchChatEntries(this.searchEntries, query);
  }
}
