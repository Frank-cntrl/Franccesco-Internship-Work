import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    // Use the global test APIs
    globals: true,
    // Environment for Workers
    environment: 'node',
    // Disable production security controls in test environment
    env: {
      IS_PRODUCTION: 'false',
    },
    // Include files matching this pattern
    include: ['src/**/__tests__/**/*.test.ts', 'src/**/*.test.ts'],
    // Coverage configuration
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'json-summary', 'html'],
      include: ['src/**/*.ts'],
      exclude: [
        'node_modules/',
        'dist/',
        'src/**/__tests__/**',
        'src/**/*.test.ts',
        'src/__mocks__/**',
        // Exclude files that require Cloudflare Workers runtime for testing
        'src/index.ts',           // Main worker entry - tested via integration tests
        'src/routes/auth.ts',     // Requires D1 database bindings
        'src/routes/emergency.ts', // Requires D1 database bindings
        'src/routes/inbox.ts',    // Requires D1 database bindings
        'src/routes/shares.ts',   // Requires D1 database bindings
        'src/routes/library-shares.ts', // Requires D1 database bindings
        'src/routes/manifest.ts',      // Requires D1 database bindings
        'src/middleware/auth.ts', // Requires D1 database bindings
        'src/observability/**',   // Requires analytics bindings
        'src/types/**',           // Type definitions only
        'src/services/argon2-init.ts', // WASM initialization - mocked in tests
      ],
      // Coverage thresholds - set to match current testable code coverage
      thresholds: {
        lines: 70,
        functions: 70,
        branches: 60,
        statements: 70,
      },
    },
  },
  resolve: {
    alias: {
      // Mock argon2-wasm-edge to avoid WASM loading issues in Node.js tests
      'argon2-wasm-edge': path.resolve(__dirname, 'src/__mocks__/argon2-wasm-edge.ts'),
      // Mock argon2-init to avoid WASM imports
      './argon2-init': path.resolve(__dirname, 'src/__mocks__/argon2-init.ts'),
    },
  },
});
