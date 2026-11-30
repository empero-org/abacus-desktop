import { describe, expect, it, vi } from "vitest";
import type { AbacusBridge, Project } from "./bridge.js";
import { createAbacusStore } from "./store.js";

function makeBridge(overrides: Partial<AbacusBridge> = {}): AbacusBridge {
  return {
    appInfo: vi.fn(async () => ({
      version: "0.1.9",
      platform: "linux",
      cli: { state: "ready" as const, version: "0.8.0", path: "/usr/bin/abacus" },
      chats: "/tmp/chats",
    })),
    detectCli: vi.fn(async () => ({
      state: "ready" as const,
      version: "0.8.0",
      path: "/usr/bin/abacus",
    })),
    recentWorkspaces: vi.fn(async () => []),
    listProjects: vi.fn(async () => []),
    launchWorkspace: vi.fn(async () => null),
    pickWorkspace: vi.fn(async () => null),
    openWorkspace: vi.fn(async (path: string) => ({ workspace: path, name: "proj", server: 1 })),
    activateSession: vi.fn(async () => ({ workspace: "/work/a", name: "a", server: 1 })),
    stopSession: vi.fn(async () => {}),
    closeWorkspace: vi.fn(async () => {}),
    forgetWorkspace: vi.fn(async () => []),
    request: vi.fn(async (method: string) => {
      if (method === "initialize") {
        return {
          serverInfo: { name: "abacus", version: "0.8.0" },
          capabilities: {},
          thread: { threadId: "t-init", name: "Init", items: [] },
        };
      }
      if (method === "thread/list") return { threads: [] };
      if (method === "config/read") return {};
      if (method === "preset/list") return { presets: [] };
      if (method === "command/list") return { commands: [] };
      if (method === "tasks/list") return { tasks: [] };
      if (method === "model/list") return { models: [], providers: [] };
      return {};
    }),
    respond: vi.fn(async () => {}),
    onMessage: vi.fn(() => () => {}),
    pathForFile: vi.fn(() => undefined),
    ...overrides,
  } as unknown as AbacusBridge;
}

describe("createAbacusStore project refresh behavior", () => {
  it("does not block openWorkspace on listProjects", async () => {
    let resolveProjects!: (projects: Project[]) => void;
    const listProjects = vi.fn(
      () =>
        new Promise<Project[]>((resolve) => {
          resolveProjects = resolve;
        }),
    );
    const store = createAbacusStore(makeBridge({ listProjects }));

    await store.getState().openWorkspace("/work/proj");
    expect(store.getState().phase).toBe("ready");
    expect(store.getState().workspace?.workspace).toBe("/work/proj");
    expect(listProjects).toHaveBeenCalledTimes(1);

    resolveProjects([
      {
        path: "/work/proj",
        name: "proj",
        exists: true,
        sessions: [],
        activeAt: "2026-11-30T00:00:00Z",
      },
    ]);
    await Promise.resolve();
    await Promise.resolve();
    expect(store.getState().projects).toHaveLength(1);
  });

  it("coalesces overlapping refreshProjects calls", async () => {
    let resolveProjects!: (projects: Project[]) => void;
    const listProjects = vi.fn(
      () =>
        new Promise<Project[]>((resolve) => {
          resolveProjects = resolve;
        }),
    );
    const store = createAbacusStore(makeBridge({ listProjects }));

    const first = store.getState().refreshProjects();
    const second = store.getState().refreshProjects();
    expect(first).toBe(second);
    expect(listProjects).toHaveBeenCalledTimes(1);

    resolveProjects([]);
    await Promise.all([first, second]);

    const third = store.getState().refreshProjects();
    expect(listProjects).toHaveBeenCalledTimes(2);
    resolveProjects([]);
    await third;
  });
});
