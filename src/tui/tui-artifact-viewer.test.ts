import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { stripAnsi } from "../terminal/ansi.js";
import { ArtifactViewerOverlay } from "./components/artifact-viewer-overlay.js";
import {
  ARTIFACT_VIEWER_MAX_LINES,
  classifyDiffLine,
  colorArtifactText,
  formatArtifactLineNumber,
  readArtifactFile,
  readGitDiff,
  resolveViewerPath,
} from "./tui-artifact-viewer.js";

describe("tui artifact viewer", () => {
  it("resolves relative file paths from the TUI working directory", () => {
    expect(resolveViewerPath("/tmp/workspace", "src/app.ts")).toBe(
      resolve("/tmp/workspace/src/app.ts"),
    );
  });

  it("formats line number gutters with padding", () => {
    expect(formatArtifactLineNumber(7, 3)).toBe("  7 | ");
  });

  it("truncates large files to the first 500 lines while counting the total", async () => {
    const dir = await mkdtemp(join(tmpdir(), "openclaw-tui-viewer-"));
    try {
      const filePath = join(dir, "viewer.txt");
      const lines = Array.from(
        { length: ARTIFACT_VIEWER_MAX_LINES + 20 },
        (_, index) => `line ${index + 1}`,
      );
      await writeFile(filePath, `${lines.join("\n")}\n`, "utf8");

      const preview = await readArtifactFile({
        cwd: dir,
        inputPath: "viewer.txt",
      });

      expect(preview.totalLines).toBe(ARTIFACT_VIEWER_MAX_LINES + 20);
      expect(preview.truncated).toBe(true);
      expect(preview.lines).toHaveLength(ARTIFACT_VIEWER_MAX_LINES);
      expect(preview.notice).toBe(
        `[truncated - showing first ${ARTIFACT_VIEWER_MAX_LINES} of ${ARTIFACT_VIEWER_MAX_LINES + 20} lines]`,
      );
      expect(preview.lines[0]).toMatchObject({ lineNumber: 1, text: "line 1" });
      expect(preview.lines.at(-1)).toMatchObject({
        lineNumber: ARTIFACT_VIEWER_MAX_LINES,
        text: `line ${ARTIFACT_VIEWER_MAX_LINES}`,
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("classifies and colors diff lines by type", () => {
    expect(classifyDiffLine("diff --git a/file b/file")).toBe("diffMeta");
    expect(classifyDiffLine("@@ -1,2 +1,2 @@")).toBe("diffMeta");
    expect(classifyDiffLine("+added")).toBe("diffAddition");
    expect(classifyDiffLine("-removed")).toBe("diffDeletion");
    expect(classifyDiffLine(" context")).toBe("diffContext");

    const addition = colorArtifactText("diffAddition", "+added");
    const deletion = colorArtifactText("diffDeletion", "-removed");
    const context = colorArtifactText("diffContext", " context");
    expect(stripAnsi(addition)).toBe("+added");
    expect(stripAnsi(deletion)).toBe("-removed");
    expect(stripAnsi(context)).toBe(" context");
  });

  it("builds a diff preview and forwards the scoped path to git diff", async () => {
    const spawnCommand = vi.fn((_command: string, _args: string[]) => {
      const stdout = new PassThrough();
      const stderr = new PassThrough();
      const handlers = new Map<string, (...values: unknown[]) => void>();

      setImmediate(() => {
        stdout.write("diff --git a/src/app.ts b/src/app.ts\n");
        stdout.write("@@ -1 +1 @@\n");
        stdout.write("-before\n");
        stdout.write("+after\n");
        stdout.end();
        stderr.end();
        handlers.get("close")?.(0);
      });

      return {
        stdout,
        stderr,
        on(event: string, handler: (...values: unknown[]) => void) {
          handlers.set(event, handler);
          return this;
        },
      };
    });

    const preview = await readGitDiff({
      cwd: "/tmp/workspace",
      inputPath: "src/app.ts",
      spawnCommand: spawnCommand as never,
    });

    expect(spawnCommand).toHaveBeenCalledWith(
      "git",
      ["diff", "HEAD", "--", "src/app.ts"],
      expect.objectContaining({ cwd: "/tmp/workspace" }),
    );
    expect(preview.subtitle).toBe("git diff HEAD -- src/app.ts");
    expect(preview.lines.map((line) => line.tone)).toEqual([
      "diffMeta",
      "diffMeta",
      "diffDeletion",
      "diffAddition",
    ]);
  });
});

describe("ArtifactViewerOverlay", () => {
  it("renders line numbers and supports scrolling plus escape to close", () => {
    const onClose = vi.fn();
    const overlay = new ArtifactViewerOverlay({
      content: {
        title: "File viewer",
        subtitle: "src/file.ts",
        totalLines: 10,
        truncated: false,
        lines: Array.from({ length: 10 }, (_, index) => ({
          lineNumber: index + 1,
          text: `line ${index + 1}`,
          tone: "plain" as const,
        })),
      },
      onClose,
      maxVisibleLines: 8,
    });

    const firstRender = overlay
      .render(80)
      .map((line) => stripAnsi(line))
      .join("\n");
    expect(firstRender).toContain(" 1 | line 1");
    expect(firstRender).toContain(" 2 | line 2");
    expect(firstRender).not.toContain("line 9");

    overlay.handleInput("j");

    const secondRender = overlay
      .render(80)
      .map((line) => stripAnsi(line))
      .join("\n");
    expect(secondRender).toContain(" 2 | line 2");
    expect(secondRender).toContain(" 3 | line 3");
    expect(secondRender).toContain(" 9 | line 9");
    expect(secondRender).not.toContain("line 1");

    overlay.handleInput("\u001b");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
