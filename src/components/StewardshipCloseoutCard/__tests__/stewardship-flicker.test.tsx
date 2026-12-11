// @vitest-environment jsdom
import { afterEach, describe, it, expect } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { StewardshipCloseoutCard } from '../index';

afterEach(() => {
  cleanup();
});

// Regression suite for owner-reported Bug #1 (container appears/disappears).
// Pins the three approved fixes: badge never asserts clear pre-resolution,
// card never unmounts after resolving empty, degraded fetch reads unavailable.

describe('StewardshipCloseoutCard flicker regressions (Bug #1)', () => {
  it('never asserts "All Funded Escrows Clear" before resolution', async () => {
    // fetch that never settles -> component stays in loading state
    globalThis.fetch = () => new Promise(() => {});
    render(<StewardshipCloseoutCard />);
    await waitFor(() =>
      expect(screen.getByTestId('stewardship-closeout-card')).toBeInTheDocument(),
    );
    // pre-resolution the clear-claim badge must NOT be present
    expect(screen.queryByText(/All Funded Escrows Clear/)).toBeNull();
    // the neutral loading status IS present
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('never unmounts after resolving empty (kills the vanish path)', async () => {
    // settled -> classifyBill returns null -> resolved-empty
    globalThis.fetch = (async () => ({
      ok: true,
      json: async () => ({ settled: true }),
    })) as unknown as typeof fetch;
    render(<StewardshipCloseoutCard />);
    await waitFor(() =>
      expect(screen.getByTestId('stewardship-closeout-card')).toBeInTheDocument(),
    );
    // card still mounted (the old return-null vanish path is gone)
    expect(screen.getByTestId('stewardship-closeout-card')).toBeInTheDocument();
    // stable all-clear message shown instead of vanishing
    expect(screen.getByText(/All funded escrows are clear/)).toBeInTheDocument();
  });

  it('degraded/failed fetch shows unavailable, never a silent clear claim', async () => {
    globalThis.fetch = async () => {
      throw new Error('network down');
    };
    render(<StewardshipCloseoutCard />);
    await waitFor(() =>
      expect(screen.getByText(/not treating this as all-clear/)).toBeInTheDocument(),
    );
    expect(screen.queryByText(/All Funded Escrows Clear ✓/)).toBeNull();
  });
});