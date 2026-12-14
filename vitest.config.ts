import { defineConfig } from "vitest/config";

// Separate from vite.config.ts so unit tests don't load the Remix plugin.
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
