import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Style sheets are emptied in tests; the palettes are checked against this one.
    css: { include: [/abacus\.css/] },
  },
});
