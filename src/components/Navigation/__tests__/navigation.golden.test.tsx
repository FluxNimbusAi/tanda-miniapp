// @vitest-environment jsdom
// APP-1 (t_f16cf60b) RE-PINNED by ENGINE-93 (t_d6b13f8b) 2026-11-29.
// The bottom tab bar IS the application shell — four routes. This golden was
// describe.skip'd by PR #96 (lock suspension during the 72h sprint) because its
// assertions pre-dated the shell: New pushed '/home?intent=create' while the
// post-shell TAB_ROUTES (#97) route new -> /create. Screens landed via
// #97/#99/#101/#102/#104; the re-pin encodes the NEW routes, pins the whole
// route table tab-by-tab, and locks the deep-link/active-derivation contract.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';

const H = vi.hoisted(() => ({ path: '/bills', query: '' as string, pushed: '' as string }));

vi.mock('next/navigation', () => ({
  usePathname: () => H.path,
  useSearchParams: () => new URLSearchParams(H.query),
  useRouter: () => ({ push: (u: string) => { H.pushed = u; } }),
}));
vi.mock('@worldcoin/mini-apps-ui-kit-react', () => ({
  Tabs: ({ value, children, onValueChange }: {
    value: string;
    children: React.ReactNode;
    onValueChange: (v: string) => void;
  }) => (
    <div data-testid="tabs" data-value={value}>
      {children}
      <button data-testid="tap-home" onClick={() => onValueChange('home')} />
      <button data-testid="tap-new" onClick={() => onValueChange('new')} />
      <button data-testid="tap-wallet" onClick={() => onValueChange('wallet')} />
      <button data-testid="tap-profile" onClick={() => onValueChange('profile')} />
    </div>
  ),
  TabItem: ({ label, className }: { label: string; className?: string }) => (
    <span className={className}>{label}</span>
  ),
}));

import { Navigation } from '@/components/Navigation';

describe('Navigation shell (APP-1, ENGINE-93 re-pin)', () => {
  afterEach(cleanup);
  beforeEach(() => { H.path = '/bills'; H.query = ''; H.pushed = ''; });

  it('renders four tabs: Home, New, Explorer, Profile', () => {
    render(<Navigation />);
    for (const label of ['Home', 'New', 'Explorer', 'Profile'])
      expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('pins the whole TAB_ROUTES table: each tab push is its real route', () => {
    // new -> /create (NOT the legacy '/home?intent=create' — defect flag (a)
    // of the S1 sprint inventory; re-pin MUST encode the new routes)
    render(<Navigation />);
    fireEvent.click(screen.getByTestId('tap-new'));
    expect(H.pushed).toBe('/create');
    cleanup();
    render(<Navigation />);
    fireEvent.click(screen.getByTestId('tap-home'));
    expect(H.pushed).toBe('/bills');
    cleanup();
    render(<Navigation />);
    fireEvent.click(screen.getByTestId('tap-wallet'));
    expect(H.pushed).toBe('/proofs');
    cleanup();
    render(<Navigation />);
    fireEvent.click(screen.getByTestId('tap-profile'));
    expect(H.pushed).toBe('/profile');
  });

  it('active tab derives from pathname across all four routes', () => {
    const cases: [string, string][] = [
      ['/bills', 'home'],
      ['/create', 'new'],
      ['/proofs', 'wallet'],
      ['/profile', 'profile'],
    ];
    for (const [path, value] of cases) {
      H.path = path;
      render(<Navigation />);
      expect(screen.getByTestId('tabs').getAttribute('data-value')).toBe(value);
      cleanup();
    }
  });

  it('deep link /bill/0x… keeps Home active (fallback pin)', () => {
    H.path = '/bill/0x1234567890abcdef1234567890abcdef12345678';
    render(<Navigation />);
    expect(screen.getByTestId('tabs').getAttribute('data-value')).toBe('home');
  });

  it('legacy intent=create query no longer hijacks active state (behavior change)', () => {
    // Pre-shell, /home?intent=create highlighted New. Post-shell the New tab
    // pushes the plain /create route, so an intent query on a non-/create path
    // must NOT flip the active tab — Home stays active on /bills?intent=create.
    H.path = '/bills';
    H.query = 'intent=create';
    render(<Navigation />);
    expect(screen.getByTestId('tabs').getAttribute('data-value')).toBe('home');
  });

  it('every tab carries the 48px touch floor (BATON-C-3 [t_6fcccd4a])', () => {
    // Live CDP sweep measured the tab buttons at 88x41 — under WCAG 44 and
    // Material 48. The ui-kit TabItem is intrinsic-height, so the floor must
    // ride in via each TabItem's className. min-h-12 = 48px.
    render(<Navigation />);
    for (const label of ['Home', 'New', 'Explorer', 'Profile'])
      expect(screen.getByText(label).className).toContain('min-h-12');
  });
});
