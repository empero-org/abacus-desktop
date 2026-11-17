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
