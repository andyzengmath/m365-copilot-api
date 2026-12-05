import { defineConfig } from "vitest/config";

// The CLI's own tests only: the proxy's packages in vendor/ are tested in their repository.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
  },
});
