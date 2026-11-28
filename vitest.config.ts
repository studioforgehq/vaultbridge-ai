import { defineConfig } from 'vitest/config';
export default defineConfig({
  envPrefix: '__VITEST_DISABLED_ENV__',
  test: {
    environment: 'jsdom',
    setupFiles: ['tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
});
