import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // jsdom, not happy-dom: these tests drive real history traversals and
    // popstate ordering, which the app's suite already proved under jsdom.
    environment: 'jsdom',
    // Lets Testing Library unmount each test's tree on its own.
    globals: true,
    setupFiles: ['./test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
