import { describe, expect, it } from "vitest";
import { shownInBar, standsAlone, toolActivity, toolSubject, toolVerb } from "./tools.js";

describe("toolVerb", () => {
  it("speaks a built-in tool's own verb at each status", () => {
    expect(toolVerb("read_file", "functionCall", "inProgress")).toBe("Reading");
    expect(toolVerb("read_file", "functionCall", "completed")).toBe("Read");
    expect(toolVerb("bash", "commandExecution", "awaitingApproval")).toBe("Wants to run");
    expect(toolVerb("edit_file", "fileChange", "aborted")).toBe("Stopped: edit");
    expect(toolVerb("bash", "commandExecution", "declined")).toBe("Did not run");
    expect(toolVerb("fetch", "functionCall", "completed")).toBe("Read");
    expect(toolVerb("timer", "functionCall", "completed")).toBe("Set a timer for");
    expect(toolVerb("timer_cancel", "functionCall", "completed")).toBe("Cancelled");
    expect(toolVerb("browser_type", "functionCall", "awaitingApproval")).toBe("Wants to type into");
  });

  it("still speaks the names older sessions used", () => {
    expect(toolVerb("run_command", "commandExecution", "completed")).toBe("Ran");
    expect(toolVerb("read_page", "functionCall", "completed")).toBe("Read");
    expect(toolVerb("read_files", "functionCall", "inProgress")).toBe("Reading");
    expect(toolVerb("list_files", "functionCall", "completed")).toBe("Listed");
  });

  it("handles dynamically loaded handle_* tools gracefully", () => {
    expect(toolVerb("handle_info", "functionCall", "completed")).toBe("Inspected");
    expect(toolVerb("handle_slice", "functionCall", "inProgress")).toBe("Reading slice of");
    expect(toolVerb("handle_grep", "functionCall", "completed")).toBe("Searched");
    expect(toolVerb("handle_recurse", "functionCall", "inProgress")).toBe("Analyzing");
    expect(toolActivity("handle_grep")).toBe("Searching saved output");
    expect(toolActivity("handle_future_tool")).toBe("Inspecting saved output");
  });
});

describe("toolSubject", () => {
  it("prefers the call's summary", () => {
    expect(toolSubject("read_file", " src/lib.rs ")).toBe("src/lib.rs");
  });

  it("names an unknown tool that has no summary, and leaves a known one bare", () => {
    expect(toolSubject("mcp__linear__create_issue", undefined)).toBe("mcp__linear__create_issue");
    expect(toolSubject("git_status", "")).toBe("");
  });

  it("leaves the name off a tool whose verb says it all", () => {
    expect(standsAlone("browser_screenshot")).toBe(true);
    expect(standsAlone("git_status")).toBe(false);
  });
});

describe("shownInBar", () => {
  it("leaves goal and task-list calls to their bars once the CLI reports them", () => {
    expect(shownInBar("task_create", { taskList: true })).toBe(true);
    expect(shownInBar("goal_update", { goal: true })).toBe(true);
    // An abacus that does not report them has no bar to show them in.
    expect(shownInBar("task_update", { goal: true })).toBe(false);
    expect(shownInBar("run_command", { goal: true, taskList: true })).toBe(false);
  });
});
