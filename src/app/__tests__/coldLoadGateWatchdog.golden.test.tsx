// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { act } from 'react';
import '@testing-library/jest-dom/vitest';
import ColdLoadGateWatchdog from '@/components/ColdLoadGateWatchdog';

// P0-A cold-load path: the fallback effect never arms on streaming initial load,
// so the root-layout watchdog must arm the named exit against the static gate.
describe('cold-load gate watchdog (P0-A)', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    document.documentElement.classList.remove('tb-cold-timeout');
  });

  it('arms the named exit html class at 10s when the static gate is still mounted', () => {
    vi.useFakeTimers();
    render(<><ColdLoadGateWatchdog /><main data-testid="route-loading">gate</main></>);
    act(() => { vi.advanceTimersByTime(10000); });
    expect(document.documentElement.classList.contains('tb-cold-timeout')).toBe(true);
  });

  it('does not arm after the gate resolved and the watchdog unmounted (control)', () => {
    vi.useFakeTimers();
    render(<><ColdLoadGateWatchdog /><main data-testid="route-loading">gate</main></>);
    act(() => { vi.advanceTimersByTime(5000); });
    cleanup();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(document.documentElement.classList.contains('tb-cold-timeout')).toBe(false);
  });

  it('documents the cold blind spot: without the watchdog no class arms at 10s', () => {
    vi.useFakeTimers();
    render(<><main data-testid="route-loading">gate</main></>);
    act(() => { vi.advanceTimersByTime(10000); });
    expect(document.documentElement.classList.contains('tb-cold-timeout')).toBe(false);
  });
});