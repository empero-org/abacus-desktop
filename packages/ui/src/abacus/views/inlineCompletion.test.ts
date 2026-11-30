import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import {
  clearGhostEffect,
  extractCompletionContext,
  inlineCompletionField,
  MAX_PREFIX_CHARS,
  MAX_SUFFIX_CHARS,
  nextWordSegment,
  setGhostEffect,
} from "./inlineCompletion.js";

describe("inlineCompletion helpers", () => {
  it("extracts bounded prefix and suffix around cursor", () => {
    const doc = "a".repeat(5000) + "X" + "b".repeat(2000);
    const { prefix, suffix } = extractCompletionContext(doc, 5000);
    expect(prefix.length).toBe(MAX_PREFIX_CHARS);
    expect(suffix.length).toBe(MAX_SUFFIX_CHARS);
    expect(suffix.startsWith("Xb")).toBe(true);
  });

  it("splits next word segments predictably", () => {
    expect(nextWordSegment("return value;")).toBe("return");
    expect(nextWordSegment(" value;")).toBe(" value");
    expect(nextWordSegment("(a, b)")).toBe("(");
    expect(nextWordSegment("\n  const x = 1")).toBe("\n  ");
    expect(nextWordSegment("")).toBe("");
  });
});

describe("inlineCompletionField", () => {
  it("sets, trims matching typed prefix, and clears on mismatch or cursor move", () => {
    let state = EditorState.create({
      doc: "const ",
      selection: { anchor: 6 },
      extensions: [inlineCompletionField],
    });
    expect(state.field(inlineCompletionField)).toBeNull();

    // Set ghost text.
    state = state.update({
      effects: setGhostEffect.of({ text: "answer = 42;", pos: 6 }),
    }).state;
    expect(state.field(inlineCompletionField)).toEqual({ text: "answer = 42;", pos: 6 });

    // Typing characters that match the start of the ghost trims smoothly without clearing.
    state = state.update({
      changes: { from: 6, to: 6, insert: "ans" },
      selection: { anchor: 9 },
    }).state;
    expect(state.field(inlineCompletionField)).toEqual({ text: "wer = 42;", pos: 9 });

    // Typing a non-matching character clears the ghost.
    state = state.update({
      changes: { from: 9, to: 9, insert: "z" },
      selection: { anchor: 10 },
    }).state;
    expect(state.field(inlineCompletionField)).toBeNull();

    // Moving the cursor away clears an active ghost.
    state = state.update({
      effects: setGhostEffect.of({ text: " = 1;", pos: 10 }),
    }).state;
    expect(state.field(inlineCompletionField)).toEqual({ text: " = 1;", pos: 10 });

    state = state.update({ selection: { anchor: 0 } }).state;
    expect(state.field(inlineCompletionField)).toBeNull();

    // Explicit clearGhostEffect clears an active ghost.
    state = state.update({
      selection: { anchor: 10 },
      effects: setGhostEffect.of({ text: " = 2;", pos: 10 }),
    }).state;
    state = state.update({ effects: clearGhostEffect.of(undefined) }).state;
    expect(state.field(inlineCompletionField)).toBeNull();
  });

  it("clears ghost when typed prefix finishes the entire suggestion", () => {
    let state = EditorState.create({
      doc: "fn ",
      selection: { anchor: 3 },
      extensions: [inlineCompletionField],
    });
    state = state.update({
      effects: setGhostEffect.of({ text: "main", pos: 3 }),
    }).state;
    state = state.update({
      changes: { from: 3, to: 3, insert: "main" },
      selection: { anchor: 7 },
    }).state;
    expect(state.field(inlineCompletionField)).toBeNull();
  });
});
