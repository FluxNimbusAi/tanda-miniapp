// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { act } from 'react';
import '@testing-library/jest-dom/vitest';
import Loading from '../loading';

// K1 #380 validation receipt: a stuck gate flips to error + Retry + World App CTA
// at the gate timeout (never an infinite silent "loading live state" gate).
// #379 ruled fix: timeout tightened 20s -> 10s.
describe('route gate 10s timeout (#379)', () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });
  it('flips stuck gate to error+retry+WorldApp CTA after 10s', () => {
    vi.useFakeTimers();
    render(<Loading />);
    expect(screen.getByTestId('route-loading')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(10000); });
    const to = screen.getByTestId('route-loading-timeout');
    expect(to).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
    expect(/World App/i.test(to.textContent || '')).toBe(true);
    expect(screen.queryByTestId('route-loading')).not.toBeInTheDocument();
  });
});
