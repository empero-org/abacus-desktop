import { describe, expect, it } from "vitest";
import { lookCell, petCell, sheetVersion } from "./pets.js";

describe("pet sheets", () => {
  it("are told apart by their size", () => {
    expect(sheetVersion(1536, 1872)).toBe(1);
    expect(sheetVersion(1536, 2288)).toBe(2);
    expect(sheetVersion(1536, 1873)).toBeNull();
    expect(sheetVersion(768, 936)).toBeNull();
  });

  it("loop through the cells their row has", () => {
    expect(petCell("idle", 1, 6)).toEqual([0, 0]);
    expect(petCell("idle", 2, 6)).toEqual([6, 0]);
    expect(petCell("running", 1, 7)).toEqual([1, 7]);
  });

  it("look towards the pointer, clockwise from up", () => {
    expect(lookCell(0, -100)).toEqual([0, 9]);
    expect(lookCell(100, 0)).toEqual([4, 9]);
    expect(lookCell(0, 100)).toEqual([0, 10]);
    expect(lookCell(-100, 0)).toEqual([4, 10]);
    expect(lookCell(-1, -100)).toEqual([0, 9]);
  });
});
