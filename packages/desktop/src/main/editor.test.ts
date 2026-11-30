import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  confinePath,
  editorCreateDir,
  editorCreateFile,
  editorListDir,
  editorListFiles,
  editorReadFile,
  editorWriteFile,
} from "./editor.js";

describe("confinePath", () => {
  it("resolves paths inside the workspace and rejects traversal escapes", () => {
    const workspace = mkdtempSync(join(tmpdir(), "abacus-editor-"));
    expect(confinePath(workspace, "src/index.ts").rel).toBe("src/index.ts");
    expect(confinePath(workspace, "").rel).toBe("");
    expect(() => confinePath(workspace, "../outside.txt")).toThrow(/escapes workspace/);
    expect(() => confinePath(workspace, "a/../../outside.txt")).toThrow(/escapes workspace/);
    expect(() => confinePath(workspace, "/etc/passwd")).toThrow(/escapes workspace/);
    expect(() => confinePath(workspace, "bad\0path")).toThrow(/invalid path/);
    expect(() => confinePath("relative/workspace", "a.ts")).toThrow(/absolute/);
  });
});

describe("editor filesystem operations", () => {
  it("lists directories sorted dirs-first and skips ignored folders", async () => {
    const workspace = mkdtempSync(join(tmpdir(), "abacus-editor-list-"));
    mkdirSync(join(workspace, "src"));
    mkdirSync(join(workspace, "docs"));
    mkdirSync(join(workspace, ".git"));
    mkdirSync(join(workspace, "node_modules"));
    mkdirSync(join(workspace, "target"));
    mkdirSync(join(workspace, "dist"));
    mkdirSync(join(workspace, ".next"));
    mkdirSync(join(workspace, "__pycache__"));
    writeFileSync(join(workspace, "README.md"), "hello");
    writeFileSync(join(workspace, "app.ts"), "export {};");

    const entries = await editorListDir(workspace);
    expect(entries.map((e) => [e.name, e.isDir])).toEqual([
      ["docs", true],
      ["src", true],
      ["app.ts", false],
      ["README.md", false],
    ]);
  });

  it("reads text files and returns null for binary or oversized files", async () => {
    const workspace = mkdtempSync(join(tmpdir(), "abacus-editor-read-"));
    writeFileSync(join(workspace, "hello.ts"), "const x = 1;\n");
    writeFileSync(join(workspace, "image.bin"), Buffer.from([0x89, 0x50, 0x00, 0x47]));
    writeFileSync(join(workspace, "huge.txt"), Buffer.alloc(2 * 1024 * 1024 + 10, 0x61));

    const text = await editorReadFile(workspace, "hello.ts");
    expect(text?.content).toBe("const x = 1;\n");
    expect(text?.path).toBe("hello.ts");
    expect(await editorReadFile(workspace, "image.bin")).toBeNull();
    expect(await editorReadFile(workspace, "huge.txt")).toBeNull();
    await expect(editorReadFile(workspace, "../escape.txt")).rejects.toThrow(/escapes workspace/);
  });

  it("rejects symlink escapes outside the workspace", async () => {
    const workspace = mkdtempSync(join(tmpdir(), "abacus-editor-sym-"));
    const outside = mkdtempSync(join(tmpdir(), "abacus-editor-out-"));
    const secret = join(outside, "secret.txt");
    writeFileSync(secret, "top-secret");
    symlinkSync(secret, join(workspace, "leak.txt"));

    await expect(editorReadFile(workspace, "leak.txt")).rejects.toThrow(/symlink/);
  });

  it("creates files/dirs, writes atomically, and lists flat files", async () => {
    const workspace = mkdtempSync(join(tmpdir(), "abacus-editor-write-"));
    await editorCreateDir(workspace, "pkg/sub");
    await editorCreateFile(workspace, "pkg/sub/a.ts");
    const { mtimeMs } = await editorWriteFile(workspace, "pkg/sub/a.ts", "export const n = 42;\n");
    expect(mtimeMs).toBeGreaterThan(0);

    const read = await editorReadFile(workspace, "pkg/sub/a.ts");
    expect(read?.content).toBe("export const n = 42;\n");

    mkdirSync(join(workspace, "node_modules/ignored"), { recursive: true });
    writeFileSync(join(workspace, "node_modules/ignored/x.js"), "ignored");
    const files = await editorListFiles(workspace);
    expect(files).toEqual(["pkg/sub/a.ts"]);
  });
});
