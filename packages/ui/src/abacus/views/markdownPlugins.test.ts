import { describe, expect, it } from "vitest";
import { extras } from "./markdownPlugins.js";

describe("extras", () => {
  it("asks for formulas and diagrams only where there are some", () => {
    expect(extras("costs $0 to $8, in $HOME, see `mermaid`")).toEqual([]);
    expect(extras("so $$x^2$$ grows")).toEqual(["math"]);
    expect(extras("- like this:\n  ```mermaid\n  graph TD\n  ```")).toEqual(["mermaid"]);
    expect(extras("$$\na\n$$\n\n~~~mermaid\ngraph TD\n~~~")).toEqual(["math", "mermaid"]);
  });
});
