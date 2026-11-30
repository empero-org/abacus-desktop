import { describe, expect, it, vi } from "vitest";
import { agentActions } from "./agentActions.js";
import type { AbacusBridge } from "./bridge.js";
import type { ConfigValueResult } from "./protocol.js";
import type { AbacusState } from "./state.js";

describe("setWindowsShell", () => {
  it("writes the windows_shell key and takes the session's answer", async () => {
    const reply: ConfigValueResult = {
      profile: "default",
      model: "openrouter/model",
      mode: "auto",
      reasoningEffort: null,
      windowsShell: "powershell",
    };
    const request = vi.fn(async () => reply);
    const applyConfig = vi.fn();
    const actions = agentActions(
      { request } as unknown as AbacusBridge,
      () => ({}) as AbacusState,
      () => {},
      { guard: (work) => work(), applyConfig },
    );
    await actions.setWindowsShell("powershell");
    expect(request).toHaveBeenCalledWith("config/value/write", {
      key: "windows_shell",
      value: "powershell",
    });
    expect(applyConfig).toHaveBeenCalledWith(reply);
  });
});

describe("writeConfigValue", () => {
  it("writes arbitrary config keys, applies state, and returns true", async () => {
    const reply: ConfigValueResult = {
      model: "openrouter/model",
      mode: "auto",
      reasoningEffort: null,
      maxTimers: 32,
      tokenCompression: true,
      projectTrusted: true,
      search: {
        enabled: true,
        backend: "searxng",
        api_key_env: null,
        instance_url: "http://localhost:8888",
      },
      showThinking: false,
      draftReplies: false,
      remoteAutoShare: false,
    };
    const request = vi.fn(async () => reply);
    const applyConfig = vi.fn();
    const actions = agentActions(
      { request } as unknown as AbacusBridge,
      () => ({}) as AbacusState,
      () => {},
      { guard: (work) => work(), applyConfig },
    );

    const ok = await actions.writeConfigValue("search_backend", "searxng");
    expect(ok).toBe(true);
    expect(request).toHaveBeenCalledWith("config/value/write", {
      key: "search_backend",
      value: "searxng",
    });
    expect(applyConfig).toHaveBeenCalledWith(reply);
  });

  it("returns false when the server rejects the write", async () => {
    const request = vi.fn(async () => {
      throw new Error("SearXNG URL must start with http:// or https://");
    });
    const applyConfig = vi.fn();
    const actions = agentActions(
      { request } as unknown as AbacusBridge,
      () => ({}) as AbacusState,
      () => {},
      {
        guard: async (work) => {
          try {
            await work();
          } catch {
            // guard swallows errors after notifying
          }
        },
        applyConfig,
      },
    );

    const ok = await actions.writeConfigValue("search_instance_url", "bad-url");
    expect(ok).toBe(false);
    expect(applyConfig).not.toHaveBeenCalled();
  });
});
