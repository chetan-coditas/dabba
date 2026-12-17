import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.ts"],
    // These are integration tests against one real shared Postgres database
    // (dabba_test), and domain functions like generateDailyOrdersForDate
    // correctly scan *all* active subscriptions — exactly as the real
    // nightly job must. Running test files in parallel would let one
    // file's fixtures bleed into another's. Serialize instead of adding
    // artificial per-test scoping that production code doesn't need.
    fileParallelism: false,
  },
});
