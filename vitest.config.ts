import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// P0.3 badge test lane (t_44ae186c). Default env is node so the seat-grants
// API route (node:sqlite) tests run for real; component files opt into jsdom
// with a `// @vitest-environment jsdom` docblock.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(process.cwd(), 'src') },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    // settlementVector + render.golden tests are node:test suites (Node 26 strips
    // TS types natively); vitest reports them as empty suites. Run directly:
    //   node --test src/lib/__tests__/settlementVector.test.ts src/components/SettlementVector/__tests__/render.golden.test.ts
    exclude: [
      '**/*.golden.test.ts',
      'src/app/__tests__/m4MultiSeat.golden.test.ts',
      'src/app/__tests__/m45Polish.golden.test.ts',
      'src/app/__tests__/m5ThreeDirectives.golden.test.ts',
      'src/app/__tests__/m55Home.golden.test.ts',
      'src/app/__tests__/w3LaunchPrep.golden.test.ts',
      'src/app/__tests__/clientBoundary.golden.test.ts',
      'src/lib/__tests__/settlementVector.test.ts',
      'src/components/SettlementVector/__tests__/render.golden.test.ts',
      'src/app/api/chain-direct/__tests__/route.golden.test.ts',
      'src/lib/__tests__/feedSelector.golden.test.ts',
      'src/app/__tests__/m2UnifiedHome.golden.test.ts',
      'src/app/__tests__/m3BillProof.golden.test.ts',
    ],
    // ENGINE-97 (t_b9632c0f): cold-start isolate workers pay vite transform
    // inside the first `await import('../route')` of the DB-route golden
    // files; on a loaded host that can exceed the default 5s test budget and
    // surfaced as the settlements.golden MISSING_DB-class flake (ENGINE-96
    // census). 30s headroom removes the class without changing semantics.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
