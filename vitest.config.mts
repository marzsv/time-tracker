import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    // Node by default; component tests opt into jsdom with a per-file
    // `@vitest-environment jsdom` directive.
    environment: "node",
    // Loads DATABASE_URL and any other variable the code reads from process.env.
    setupFiles: ["dotenv/config", "./vitest.setup.ts"],
  },
});
