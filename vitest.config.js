import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    include: ["test/**/*.test.jsx"],
    // Full parallel runs can exceed Vitest's 5 s default on constrained CI
    // hosts even though the same interaction tests pass in isolation.
    testTimeout: 15_000,
  },
});
