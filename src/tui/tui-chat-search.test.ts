import { describe, expect, it } from "vitest";
import {
  buildChatSearchSnippet,
  cycleChatSearchIndex,
  searchChatEntries,
  type ChatSearchEntry,
} from "./tui-chat-search.js";

describe("searchChatEntries", () => {
  it("matches chat entries case-insensitively across message types", () => {
    const entries: ChatSearchEntry[] = [
      { id: "1", type: "system", text: "Gateway Connected", timestamp: 1 },
      { id: "2", type: "user", text: "Find the Broken test", timestamp: 2 },
      { id: "3", type: "assistant", text: "I found a broken test in tui", timestamp: 3 },
      { id: "4", type: "tool", text: "read_file\nBROKEN.ts", timestamp: 4 },
    ];

    const matches = searchChatEntries(entries, "broken");

    expect(matches.map((match) => match.entryId)).toEqual(["2", "3", "4"]);
    expect(matches.map((match) => match.entryType)).toEqual(["user", "assistant", "tool"]);
  });
});

describe("buildChatSearchSnippet", () => {
  it("builds a trimmed one-line snippet around the first substring match", () => {
    const snippet = buildChatSearchSnippet(
      "one two three four five six seven eight nine ten eleven",
      "six",
      20,
    );

    expect(snippet.match.toLowerCase()).toBe("six");
    expect(snippet.hasLeadingEllipsis).toBe(true);
    expect(snippet.hasTrailingEllipsis).toBe(true);
    expect(`${snippet.prefix}${snippet.match}${snippet.suffix}`).toContain("six");
    expect(`${snippet.prefix}${snippet.match}${snippet.suffix}`).not.toContain("\n");
  });
});

describe("cycleChatSearchIndex", () => {
  it("cycles forward and backward through search results", () => {
    expect(cycleChatSearchIndex(-1, 3, 1)).toBe(0);
    expect(cycleChatSearchIndex(0, 3, 1)).toBe(1);
    expect(cycleChatSearchIndex(2, 3, 1)).toBe(0);
    expect(cycleChatSearchIndex(0, 3, -1)).toBe(2);
  });
});
