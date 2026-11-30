// Workspace-confined filesystem access for the built-in code editor.
// Every path is resolved against the workspace root and checked against
// traversal (`..`) and symlink escapes before touching disk.

import { randomBytes } from "node:crypto";
import {
  mkdir,
  open,
  readdir,
  readFile as fsReadFile,
  realpath,
  rename,
  stat,
  unlink,
  writeFile as fsWriteFile,
} from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { ipcMain } from "electron";
import type { EditorDirEntry, EditorFileContent } from "@abacus/ui/bridge";

const SKIP_DIRS = new Set([".git", "node_modules", "target", "dist", ".next", "__pycache__"]);
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_LIST_FILES = 3000;
const BINARY_CHECK_BYTES = 8192;

export interface ConfinedPath {
  root: string;
  full: string;
  rel: string;
}

function toPosix(path: string): string {
  return sep === "/" ? path : path.split(sep).join("/");
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
}

/** Resolve `relPath` strictly inside `workspace`, rejecting any escape attempt. */
export function confinePath(workspace: string, relPath = ""): ConfinedPath {
  if (typeof workspace !== "string" || !workspace.trim() || !isAbsolute(workspace)) {
    throw new Error("workspace must be an absolute path");
  }
  if (typeof relPath !== "string" || relPath.includes("\0")) {
    throw new Error("invalid path");
  }
  const root = resolve(workspace);
  const full = relPath === "" ? root : resolve(root, relPath);
  if (!isInside(root, full)) {
    throw new Error("path escapes workspace");
  }
  const rel = toPosix(relative(root, full));
  return { root, full, rel };
}

/** Verify that an existing path (or its nearest existing ancestor) does not escape via symlinks. */
async function assertRealInside(root: string, target: string): Promise<void> {
  const realRoot = await realpath(root);
  let probe = target;
  for (;;) {
    try {
      const realProbe = await realpath(probe);
      if (!isInside(realRoot, realProbe)) {
        throw new Error("path escapes workspace via symlink");
      }
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") throw error;
      const parent = dirname(probe);
      if (parent === probe) throw new Error("path escapes workspace");
      probe = parent;
    }
  }
}

export async function editorListDir(workspace: string, relDir = ""): Promise<EditorDirEntry[]> {
  const { root, full, rel } = confinePath(workspace, relDir);
  await assertRealInside(root, full);
  const entries = await readdir(full, { withFileTypes: true });
  const results: EditorDirEntry[] = [];
  for (const entry of entries) {
    const isDir = entry.isDirectory();
    if (isDir && SKIP_DIRS.has(entry.name)) continue;
    const entryFull = join(full, entry.name);
    let size = 0;
    if (!isDir) {
      size = await stat(entryFull).then(
        (info) => (info.isFile() ? info.size : 0),
        () => 0,
      );
    }
    results.push({
      name: entry.name,
      path: rel ? `${rel}/${entry.name}` : entry.name,
      isDir,
      size,
    });
  }
  results.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
  return results;
}

export async function editorReadFile(
  workspace: string,
  relPath: string,
): Promise<EditorFileContent | null> {
  const { root, full, rel } = confinePath(workspace, relPath);
  if (!rel) throw new Error("file path is required");
  await assertRealInside(root, full);
  const info = await stat(full).catch(() => null);
  if (!info || !info.isFile() || info.size > MAX_FILE_BYTES) return null;
  const buf = await fsReadFile(full);
  if (buf.subarray(0, BINARY_CHECK_BYTES).includes(0)) return null;
  return {
    content: buf.toString("utf8"),
    path: rel,
    size: buf.length,
    mtimeMs: info.mtimeMs,
  };
}

export async function editorWriteFile(
  workspace: string,
  relPath: string,
  content: string,
): Promise<{ mtimeMs: number }> {
  const { root, full, rel } = confinePath(workspace, relPath);
  if (!rel) throw new Error("file path is required");
  if (typeof content !== "string") throw new Error("content must be a string");
  await assertRealInside(root, full);
  const dir = dirname(full);
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `.abacus-tmp-${process.pid}-${randomBytes(6).toString("hex")}`);
  try {
    await fsWriteFile(tmp, content, "utf8");
    await rename(tmp, full);
  } catch (error) {
    await unlink(tmp).catch(() => {});
    throw error;
  }
  const info = await stat(full);
  return { mtimeMs: info.mtimeMs };
}

export async function editorCreateFile(workspace: string, relPath: string): Promise<void> {
  const { root, full, rel } = confinePath(workspace, relPath);
  if (!rel) throw new Error("file path is required");
  await assertRealInside(root, full);
  await mkdir(dirname(full), { recursive: true });
  const handle = await open(full, "wx");
  await handle.close();
}

export async function editorCreateDir(workspace: string, relPath: string): Promise<void> {
  const { root, full, rel } = confinePath(workspace, relPath);
  if (!rel) throw new Error("directory path is required");
  await assertRealInside(root, full);
  await mkdir(full, { recursive: true });
}

export async function editorListFiles(workspace: string): Promise<string[]> {
  const { root, full } = confinePath(workspace, "");
  await assertRealInside(root, full);
  const files: string[] = [];
  const queue: string[] = [""];
  while (queue.length > 0 && files.length < MAX_LIST_FILES) {
    const relDir = queue.shift()!;
    const absDir = relDir ? join(root, relDir) : root;
    const entries = await readdir(absDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        queue.push(relDir ? `${relDir}/${entry.name}` : entry.name);
      } else if (entry.isFile()) {
        files.push(relDir ? `${relDir}/${entry.name}` : entry.name);
        if (files.length >= MAX_LIST_FILES) break;
      }
    }
  }
  files.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  return files;
}

export function answerEditorRequests(): void {
  ipcMain.handle("editor:listDir", (_event, workspace: unknown, relDir: unknown) =>
    editorListDir(String(workspace ?? ""), typeof relDir === "string" ? relDir : ""),
  );
  ipcMain.handle("editor:readFile", (_event, workspace: unknown, relPath: unknown) =>
    editorReadFile(String(workspace ?? ""), String(relPath ?? "")),
  );
  ipcMain.handle(
    "editor:writeFile",
    (_event, workspace: unknown, relPath: unknown, content: unknown) =>
      editorWriteFile(
        String(workspace ?? ""),
        String(relPath ?? ""),
        typeof content === "string" ? content : "",
      ),
  );
  ipcMain.handle("editor:createFile", (_event, workspace: unknown, relPath: unknown) =>
    editorCreateFile(String(workspace ?? ""), String(relPath ?? "")),
  );
  ipcMain.handle("editor:createDir", (_event, workspace: unknown, relPath: unknown) =>
    editorCreateDir(String(workspace ?? ""), String(relPath ?? "")),
  );
  ipcMain.handle("editor:listFiles", (_event, workspace: unknown) =>
    editorListFiles(String(workspace ?? "")),
  );
}
