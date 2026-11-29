import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
    globalSetup: ['./test/global-setup.ts'],
    environment: 'node',
    // Integration tests share one test database; run files sequentially.
    fileParallelism: false,
    testTimeout: 15_000,
  },
});
