import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Run in a Node.js environment (no browser APIs needed for backend tests)
    environment: 'node',
    // Runs before every test file — sets the environment variables that
    // src/config.ts requires at startup
    setupFiles: ['./src/test/setup.ts'],
  },
})
