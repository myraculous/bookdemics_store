import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/**/*.test.ts", "apps/worker/**/*.test.ts"],
    environment: "node",
    // Integration tests need DATABASE_URL; they skip themselves when it is absent.
    pool: "forks",
    // Integration files share one test database, so run files one at a time.
    fileParallelism: false,
  },
});
