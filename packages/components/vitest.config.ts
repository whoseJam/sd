import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@whosejam/sd-core": path.resolve(
        import.meta.dirname,
        "../core/src/sd.ts",
      ),
      "@": path.resolve(import.meta.dirname, "../core/src"),
    },
  },
  test: {
    environment: "happy-dom",
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
  },
});
