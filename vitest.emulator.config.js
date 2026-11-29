import { defineConfig } from 'vitest/config'
// Integration tests that run the REAL cloudStore against the Firestore emulator (see `npm run test:rules`).
export default defineConfig({ test: { include: ['tests/emulator/**/*.emulator.js'], testTimeout: 30000, hookTimeout: 30000 } })
