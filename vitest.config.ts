import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 20000,
    pool: "forks",
    fileParallelism: false,
    env: {
      ORVYX_DB: "sqlite",
      ORVYX_DB_PATH: ":memory:",
      ORVYX_ENCRYPTION_KEY: "test-encryption-key-orvyx-0123456789",
      ORVYX_TEST_MODE: "1",
    },
  },
});
