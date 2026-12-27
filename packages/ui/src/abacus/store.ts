// The window's state and the actions that change it.
//
// One window drives one `abacus app-server`. The store owns the session's
// lifecycle (no workspace, connecting, ready, crashed), the thread list, and
// the open thread, and every action goes through the bridge. Rendering never
// talks to the bridge directly.

import { create } from "zustand";
import type { AbacusBridge, ServerMessage } from "./bridge.js";
import {
  classifyRequest,
  INITIAL_CONFIG_STATE,
  type BackgroundTask,
  type ConfigValueResult,
  type InitializeResult,
  type Item,
  type ThreadSnapshot,
  type Notifications,
  type ThreadSummary,
} from "./protocol.js";
import { isAttachableImage, readAttachment } from "./attachments.js";
import { mergeCommands } from "./completion.js";
import { addPending, applyNotification, resolvePending, threadFromSnapshot } from "./thread.js";
import { DEFAULT_TOOL_FORMATS, serverLists } from "./lists.js";
import { messageActions } from "./messageActions.js";
import { applyConfigState, limitsOf, modelActions, syncModelCatalogState } from "./modelActions.js";
import { agentActions } from "./agentActions.js";
import { updateActions, watchUpdates } from "./updateActions.js";
import { editActions } from "./editActions.js";
import { timerActions } from "./timerActions.js";
import { rewindActions } from "./rewindActions.js";
import { busy, park, savedSection, sessionActions, unanswerable } from "./sessionActions.js";
import { sleeping } from "./sleep.js";

import type { AbacusState } from "./state.js";

export type { AbacusState, Notice, Phase } from "./state.js";

let noticeCounter = 0;
// Messages from other sessions held for the person are news, not a problem.
const INFO_NOTICE = /^(steering|noted|mode) —|^message from .+ —|^(A message|\d+ messages) from /;
let unsubscribe: (() => void) | null = null;

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // Electron prefixes errors thrown in the main process; the person needs only the reason.
  return message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, "");
}

export function createAbacusStore(bridge: AbacusBridge) {
  return create<AbacusState>((set, get) => {
    // Requests go through `live`, which wakes a thread whose server went to sleep.
    const { live, wake } = sleeping(bridge, get, set);
    const { refreshConfig, refreshModels, refreshPresets, refreshCommands, refreshTasks } =
      serverLists(live, get, set);
    const guard = async (work: () => Promise<void>) => {
      try {
        await work();
      } catch (error) {
        get().notify(errorMessage(error), "error");
      }
    };
    // As `guard`, for the actions whose result the caller goes on with.
    const attempt = async <T>(work: () => Promise<T>): Promise<T | null> => {
      try {
        return await work();
      } catch (error) {
        get().notify(errorMessage(error), "error");
        return null;
      }
    };

    const applyConfig = (result: ConfigValueResult) => applyConfigState(get, set, result);

    const helpers = { guard, attempt, applyConfig, refreshConfig, refreshModels, errorMessage };
    const messages = messageActions(live, get, set, guard);
    const sessions = sessionActions(live, get, set, { guard, refreshTasks });
    // Overlapping refreshes share one in-flight IPC call.
    let refreshingProjects: Promise<void> | null = null;

    const onMessage = (message: ServerMessage) => {
      // A thread the window left, still working.
      if (message.server !== undefined && message.server !== get().server) {
        sessions.onParked({ ...message, server: message.server });
        return;
      }
      // Nothing happened for a while, so the server stopped; the thread
      // stays on screen and the next request starts it again.
      if (message.kind === "notification" && message.method === "server/idle") {
        set({ asleep: true });
        return;
      }
      if (message.kind === "exit" && get().asleep) {
        set({ server: null });
        return;
      }
      if (message.kind === "exit") {
        set({ phase: "crashed", crash: { code: message.code, tail: message.tail } });
        return;
      }
      if (message.kind === "request") {
        const request = classifyRequest(message.id, message.method, message.params);
        const thread = get().thread;
        if (!request || !thread) {
          // Never leave the agent blocked on something this window cannot show.
          void bridge.respond(message.id, unanswerable(message.method));
          return;
        }
        set({ thread: addPending(thread, request) });
        return;
      }
      if (message.method === "warning") {
        const text = (message.params as { message?: string }).message ?? "warning";
        // The agent's running commentary (what it took the task to be, a
        // steer or note landing) shares this channel with real warnings.
        get().notify(text, INFO_NOTICE.test(text) ? "info" : "warning");
        return;
      }
      if (message.method === "sessions/synced") {
        void get().refreshProjects();
        return;
      }
      if (message.method === "tasks/updated") {
        set({ tasks: (message.params as { tasks: BackgroundTask[] }).tasks });
        return;
      }
      if (
        message.method === "thread/model/updated" ||
        message.method === "thread/profile/updated"
      ) {
        const update = message.params as ConfigValueResult;
        applyConfig(update);
        syncModelCatalogState(
          get,
          set,
          update.model || update.profile || "",
          update.favorites,
          update.recentModels,
        );
        return;
      }
      const thread = get().thread;
      if (thread) set({ thread: applyNotification(thread, message.method, message.params) });
      if (message.method === "turn/completed") {
        void messages.flushQueued(message.params as Notifications["turn/completed"]);
      }
      if (message.method === "turn/steer/delivered") {
        messages.delivered(message.params as Notifications["turn/steer/delivered"]);
      }
      if (message.method === "turn/completed" || message.method === "thread/name/updated") {
        void get().refreshThreads();
        void get().refreshProjects();
      }
    };

    return {
      phase: "booting",
      appInfo: null,
      cli: null,
      recent: [],
      workspace: null,
      server: null,
      asleep: false,
      parked: {},
      unread: {},
      serverVersion: null,
      capabilities: {},
      threads: [],
      projects: null,
      thread: null,
      section: savedSection(),
      view: "chat",
      settingsTab: "model",
      settingsAddProvider: false,
      settingsFocus: null,
      modelSwitcherOpen: false,
      modelSwitcherProvider: null,
      updates: null,
      needsSetup: false,
      ...INITIAL_CONFIG_STATE,
      models: [],
      modelsLoading: false,
      favorites: [],
      recentModels: [],
      roles: {},
      modelOverrides: {},
      toolFormatChoices: DEFAULT_TOOL_FORMATS,
      providers: [],
      presets: [],
      catalogs: {},
      notices: [],
      crash: null,
      drafts: {},
      attachments: {},
      queued: {},
      sendingNow: {},
      commands: mergeCommands([]),
      tasks: [],
      turnChanges: null,

      async boot() {
        const [appInfo, recent, launch] = await Promise.all([
          bridge.appInfo(),
          bridge.recentWorkspaces(),
          bridge.launchWorkspace(),
        ]);
        set({ appInfo, cli: appInfo.cli, recent, phase: "welcome" });
        unsubscribe?.();
        unsubscribe = bridge.onMessage(onMessage);
        void get().refreshProjects();
        watchUpdates(get);
        if (launch && appInfo.cli.state === "ready") await get().openWorkspace(launch);
      },

      async refreshCli() {
        set({ cli: await bridge.detectCli() });
        void get().refreshProjects();
      },

      async pickAndOpen() {
        const path = await bridge.pickWorkspace();
        if (path) await get().openWorkspace(path);
      },

      async openWorkspace(path) {
        // A thread still working keeps its server: it runs on, parked.
        const keep = busy(get());
        if (keep) park(get, set);
        set({
          phase: "connecting",
          crash: null,
          thread: null,
          server: null,
          asleep: false,
          threads: [],
          tasks: [],
          view: "chat",
        });
        try {
          const workspace = await bridge.openWorkspace(path, keep);
          // Before its first frame, so the window knows the frames are its own.
          set({ server: workspace.server ?? null });
          const init = await bridge.request<InitializeResult>("initialize", {
            clientInfo: { name: "abacus-desktop", version: get().appInfo?.version ?? "0.0.0" },
          });
          set({
            workspace,
            serverVersion: init.serverInfo.version,
            capabilities: init.capabilities ?? {},
            needsSetup: init.needsSetup ?? false,
            idleCompaction: init.idleCompaction ?? true,
            goalAudit: init.goalAudit ?? false,
            agentLimits: limitsOf(init),
            maxTimers: init.maxTimers ?? 16,
            // Only an abacus running on Windows has a shell to pick.
            windowsShell: init.capabilities?.windowsShell ? (init.windowsShell ?? "cmd") : null,
            catalogs: {},
            thread: threadFromSnapshot(init.thread),
            phase: "ready",
          });
          // Do not block workspace/session switching on a full-machine session scan.
          void get().refreshProjects();
          await Promise.all([
            get().refreshThreads(),
            refreshConfig(),
            refreshPresets(),
            refreshCommands(),
            refreshTasks(),
          ]);
          void refreshModels();
        } catch (error) {
          set({ phase: "welcome", recent: await bridge.recentWorkspaces() });
          get().notify(errorMessage(error), "error");
        }
      },

      async closeWorkspace() {
        await bridge.closeWorkspace();
        set({
          phase: "welcome",
          workspace: null,
          server: null,
          asleep: false,
          thread: null,
          threads: [],
          recent: await bridge.recentWorkspaces(),
        });
        void get().refreshProjects();
      },

      async forgetWorkspace(path) {
        set({ recent: await bridge.forgetWorkspace(path) });
        void get().refreshProjects();
      },

      refreshProjects() {
        return (refreshingProjects ??= bridge
          .listProjects()
          .then(
            (projects) => set({ projects }),
            () => set({ projects: null }),
          )
          .finally(() => {
            refreshingProjects = null;
          }));
      },

      setView(view) {
        set({ view, settingsFocus: null, settingsAddProvider: false });
      },

      ...sessions.actions,

      forkThread: (threadId) =>
        guard(async () => {
          const params = threadId ? { threadId } : {};
          const snapshot = await live.request<ThreadSnapshot>("thread/fork", params);
          set({ thread: threadFromSnapshot(snapshot), view: "chat" });
          // The fork is in this project, whose sessions the thread list holds.
          await get().refreshThreads();
        }),

      renameThread: (name) =>
        guard(async () => void (await live.request("thread/name/set", { name }))),

      async refreshThreads() {
        try {
          // A sleeping thread is not woken just to list its neighbours again.
          if (get().asleep) return;
          const { threads } = await bridge.request<{ threads: ThreadSummary[] }>("thread/list");
          set({ threads });
        } catch {
          // Sessions can be off (`--no-session`); the list is then simply empty.
          set({ threads: [] });
        }
      },

      ...messages.actions,

      interrupt: () => guard(async () => void (await live.request("turn/interrupt"))),

      answerApproval: (id, decision) =>
        guard(async () => {
          await bridge.respond(id, { decision });
          const thread = get().thread;
          if (thread) set({ thread: resolvePending(thread, id) });
        }),

      answerQuestion: (id, selected, custom) =>
        guard(async () => {
          await bridge.respond(id, custom ? { selected, custom } : { selected });
          const thread = get().thread;
          if (thread) set({ thread: resolvePending(thread, id) });
        }),

      ...modelActions(live, get, set, helpers),
      refreshConfig,
      refreshModels,

      ...agentActions(live, get, set, { guard, applyConfig }),
      ...updateActions(live, get, set, errorMessage),
      ...editActions(live, get, set, errorMessage),
      ...timerActions(live, get, errorMessage),
      ...rewindActions(live, get, set, errorMessage),
      wake,

      async attach(files) {
        const thread = get().thread;
        if (!thread || files.length === 0) return;
        const { imageInput, fileInput } = get().capabilities;
        const usable = files.filter((file) => (isAttachableImage(file) ? imageInput : fileInput));
        if (usable.length < files.length) {
          get().notify(
            "This abacus is too old to take these attachments. Update it, then reopen the project.",
            "warning",
          );
        }
        const read = await Promise.allSettled(
          usable.map((file) => readAttachment(file, bridge.pathForFile(file))),
        );
        const added = read.flatMap((result) =>
          result.status === "fulfilled" ? [result.value] : [],
        );
        for (const result of read) {
          if (result.status === "rejected") get().notify(errorMessage(result.reason), "warning");
        }
        const current = get().attachments[thread.threadId] ?? [];
        set({ attachments: { ...get().attachments, [thread.threadId]: [...current, ...added] } });
      },

      detach(id) {
        const thread = get().thread;
        if (!thread) return;
        const current = get().attachments[thread.threadId] ?? [];
        set({
          attachments: {
            ...get().attachments,
            [thread.threadId]: current.filter((image) => image.id !== id),
          },
        });
      },

      async searchFiles(query) {
        if (!get().capabilities.fileSearch || get().phase !== "ready") return [];
        try {
          const { files } = await live.request<{ files: string[] }>("files/search", {
            query,
            limit: 30,
          });
          return files;
        } catch {
          return [];
        }
      },

      stopTask: (id) => guard(async () => void (await live.request("task/stop", { id }))),

      clearTasks: () =>
        guard(async () => {
          const { tasks } = await live.request<{ tasks: BackgroundTask[] }>("tasks/clear");
          set({ tasks });
        }),

      async readTask(id) {
        try {
          return await live.request<{ task: BackgroundTask; items: Item[] }>("task/read", { id });
        } catch {
          return null;
        }
      },

      compact: () =>
        guard(async () => {
          if (!get().capabilities.compact) {
            get().notify(
              "This abacus is too old to compact from the window. Update it, then reopen the project.",
              "warning",
            );
            return;
          }
          const { before, after } = await live.request<{ before: number; after: number }>(
            "thread/compact",
          );
          get().notify(`Compacted the conversation from ${before} to ${after} messages.`);
        }),

      notify(message, tone = "info") {
        const notice = { id: ++noticeCounter, message, tone };
        set({ notices: [...get().notices.slice(-4), notice] });
      },

      dismissNotice(id) {
        set({ notices: get().notices.filter((notice) => notice.id !== id) });
      },
    };
  });
}

export type AbacusStore = ReturnType<typeof createAbacusStore>;
