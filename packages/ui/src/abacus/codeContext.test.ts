import { beforeEach, describe, expect, it } from "vitest";
import { formatCodeContextPrompt, formatLineRange, useCodeContext } from "./codeContext.js";

describe("codeContext store and prompt formatting", () => {
  beforeEach(() => {
    useCodeContext.getState().clearCodeContext();
    useCodeContext.getState().clearFocusTarget();
  });

  it("queues, updates, removes, and clears code context items", () => {
    const store = useCodeContext.getState();
    const first = store.addCodeContext({
      path: "src/app.ts",
      startLine: 10,
      endLine: 15,
      code: "const a = 1;",
    });
    const second = store.addCodeContext({
      path: "src/util.ts",
      startLine: 3,
      endLine: 3,
      code: "export const b = 2;",
      comment: "  Rename this  ",
    });

    expect(useCodeContext.getState().items).toHaveLength(2);
    expect(useCodeContext.getState().items[1]?.comment).toBe("Rename this");

    store.updateCodeContextComment(first.id, "Check edge case");
    expect(useCodeContext.getState().items[0]?.comment).toBe("Check edge case");

    store.removeCodeContext(second.id);
    expect(useCodeContext.getState().items.map((i) => i.id)).toEqual([first.id]);

    store.clearCodeContext();
    expect(useCodeContext.getState().items).toEqual([]);
  });

  it("formats line ranges and prepends XML context blocks to prompts", () => {
    expect(formatLineRange(5, 5)).toBe("L5");
    expect(formatLineRange(10, 24)).toBe("L10-L24");

    expect(formatCodeContextPrompt([], "Hello")).toBe("Hello");

    const formatted = formatCodeContextPrompt(
      [
        {
          id: "1",
          path: "src/index.ts",
          startLine: 10,
          endLine: 24,
          code: "function run() {}",
          comment: 'Make "run" async',
        },
        {
          id: "2",
          path: "src/main.ts",
          startLine: 4,
          endLine: 4,
          code: "run();",
        },
      ],
      "Please update this.",
    );

    expect(formatted).toBe(
      [
        '<code_context file="src/index.ts" lines="10-24" comment="Make &quot;run&quot; async">',
        "function run() {}",
        "</code_context>",
        "",
        '<code_context file="src/main.ts" lines="4">',
        "run();",
        "</code_context>",
        "",
        "Please update this.",
      ].join("\n"),
    );
  });

  it("tracks focus target requests for jumping from Composer chips to CodePane", () => {
    const store = useCodeContext.getState();
    store.focusCodeLocation("src/app.ts", 42);
    expect(useCodeContext.getState().focusTarget).toMatchObject({
      path: "src/app.ts",
      line: 42,
    });
    store.clearFocusTarget();
    expect(useCodeContext.getState().focusTarget).toBeNull();
  });
});
