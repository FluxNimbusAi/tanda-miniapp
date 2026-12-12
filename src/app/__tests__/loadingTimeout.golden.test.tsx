// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { act } from 'react';
import '@testing-library/jest-dom/vitest';
import Loading from '../loading';

// K1 #380 validation receipt: a stuck gate flips to error + Retry + World App CTA
// at the 20s timeout (never an infinite silent "loading live state" gate).
describe('route gate 20s timeout (K1 #380)', () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });
  it('flips stuck gate to error+retry+WorldApp CTA after 20s', () => {
    vi.useFakeTimers();
    render(<Loading />);
    expect(screen.getByTestId('route-loading')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(20000); });
    const to = screen.getByTestId('route-loading-timeout');
    expect(to).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
    expect(/World App/i.test(to.textContent || '')).toBe(true);
    expect(screen.queryByTestId('route-loading')).not.toBeInTheDocument();
  });
  it('#379 fix: named exit flips at exactly 10s, not 20s, and names itself', () => {
    vi.useFakeTimers();
    render(<Loading />);
    act(() => { vi.advanceTimersByTime(9999); });
    expect(screen.getByTestId('route-loading')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1); });
    const to = screen.getByTestId('route-loading-timeout');
    expect(to).toBeInTheDocument();
    expect(/world app connection timed out/i.test(to.textContent || '')).toBe(true);
  });
});
