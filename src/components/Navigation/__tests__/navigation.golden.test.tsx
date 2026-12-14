// @vitest-environment jsdom
// APP-1 (t_f16cf60b) RE-PINNED by ENGINE-93 (t_d6b13f8b) 2026-11-29.
// RE-PIN C-9 (t_cbc01a11) 2026-11-30: the ui-kit mock now encodes the REAL
// vendor DOM (Radix ToggleGroup: role="group" root, data-state="on"/"off"
// buttons, aria-pressed) and the lane adds a CSS<->DOM contract test — the
// run755/756 sweep caught globals.css keying on a tablist that never ships.
// U5-P0 RE-PIN (owner directive 2026-12-13, gm_20261213_flux_2251): the shell
// is now Home | Save | New | Learn | Profile — Save rides tab 2, /bills folds
// into New's My Splits view, /learn is the Single-Card Split Simulator.
// The bottom tab bar IS the application shell — five routes. This golden was
// describe.skip'd by PR #96 (lock suspension during the 72h sprint) because its
// assertions pre-dated the shell: New pushed '/home?intent=create' while the
// post-shell TAB_ROUTES (#97) route new -> /create. Screens landed via
// #97/#99/#101/#102/#104; the re-pin encodes the NEW routes, pins the whole
// route table tab-by-tab, and locks the deep-link/active-derivation contract.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';

const H = vi.hoisted(() => ({ path: '/bills', query: '' as string, pushed: '' as string }));

vi.mock('next/navigation', () => ({
  usePathname: () => H.path,
  useSearchParams: () => new URLSearchParams(H.query),
  useRouter: () => ({ push: (u: string) => { H.pushed = u; } }),
}));
// C-9 RE-PIN: mock mirrors the REAL vendor DOM (verified against
// node_modules/@worldcoin/mini-apps-ui-kit-react/dist/components/Tabs/Tabs.js
// + Radix react-toggle-group 1.1.10 / react-toggle 1.1.9): Tabs =
// ToggleGroup.Root => div[role="group"] with className merged; TabItem =
// Toggle button carrying value + data-state="on"/"off" + aria-pressed, with
// NO role and NO [data-state=active]/aria-selected. Active state flows via
// context (same as Radix collection) so children need no cloned props.
vi.mock('@worldcoin/mini-apps-ui-kit-react', async () => {
  const React = await import('react');
  const TabsCtx = React.createContext<string>('');
  const Tabs = ({ value, children, onValueChange, className }: {
    value: string;
    children: React.ReactNode;
    onValueChange: (v: string) => void;
    className?: string;
  }) => (
    <TabsCtx.Provider value={value}>
      <div role="group" data-testid="tabs" data-value={value} className={className}>
        {children}
        <button data-testid="tap-home" onClick={() => onValueChange('home')} />
        <button data-testid="tap-save" onClick={() => onValueChange('save')} />
        <button data-testid="tap-new" onClick={() => onValueChange('new')} />
        <button data-testid="tap-learn" onClick={() => onValueChange('learn')} />
        <button data-testid="tap-profile" onClick={() => onValueChange('profile')} />
      </div>
    </TabsCtx.Provider>
  );
  const TabItem = ({ value, icon, label, className }: {
    value: string;
    icon?: React.ReactNode;
    label?: string;
    className?: string;
  }) => {
    const active = React.useContext(TabsCtx) === value;
    return (
      <button
        type="button"
        value={value}
        data-state={active ? 'on' : 'off'}
        aria-pressed={active}
        className={`w-full flex-1 flex flex-col group ${className ?? ''}`}
      >
        <span aria-hidden="true">{icon}</span>
        {label && <span className="text-2xs">{label}</span>}
      </button>
    );
  };
  return { Tabs, TabItem };
});

import { Navigation } from '@/components/Navigation';

describe('Navigation shell (APP-1, ENGINE-93 re-pin)', () => {
  afterEach(cleanup);
  beforeEach(() => { H.path = '/bills'; H.query = ''; H.pushed = ''; });

  it('renders five tabs: Home, Save, New, Learn, Profile (U5-P0 one-to-one law)', () => {
    render(<Navigation />);
    for (const label of ['Home', 'Save', 'New', 'Learn', 'Profile'])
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
    expect(H.pushed).toBe('/'); // M5: Home is ROOT — the /bills alias WAS the 2x-tap bug
    cleanup();
    render(<Navigation />);
    fireEvent.click(screen.getByTestId('tap-save'));
    expect(H.pushed).toBe('/save'); // U5-P0: Save rides tab 2
    cleanup();
    render(<Navigation />);
    fireEvent.click(screen.getByTestId('tap-learn'));
    expect(H.pushed).toBe('/learn'); // U5-P0: Single-Card Split Simulator
    cleanup();
    render(<Navigation />);
    fireEvent.click(screen.getByTestId('tap-profile'));
    expect(H.pushed).toBe('/profile');
  });

  it('active tab derives from pathname across all five routes', () => {
    const cases: [string, string][] = [
      ['/', 'home'],
      ['/home', 'home'],
      ['/save', 'save'],
      ['/create', 'new'],
      ['/bills', 'new'], // U5-P0: /bills folds into New's My Splits view
      ['/learn', 'learn'], // U5-P0: Single-Card Split Simulator
      ['/proofs', 'home'], // Wave U2: /proofs is a subpage, not a tab
      ['/explorer', 'home'],
      ['/profile', 'profile'],
      ['/guide', 'profile'],
    ];
    for (const [path, value] of cases) {
      H.path = path;
      render(<Navigation />);
      expect(screen.getByTestId('tabs').getAttribute('data-value')).toBe(value);
      cleanup();
    }
  });

  it('deep link /bill/0x… highlights NEW (U5-P0: bill detail is New-world/My Splits)', () => {
    H.path = '/bill/0x1234567890abcdef1234567890abcdef12345678';
    render(<Navigation />);
    expect(screen.getByTestId('tabs').getAttribute('data-value')).toBe('new');
  });

  it('intent query can never hijack active state (M5: searchParams unused)', () => {
    H.path = '/bills';
    H.query = 'intent=create';
    render(<Navigation />);
    expect(screen.getByTestId('tabs').getAttribute('data-value')).toBe('new'); // U5-P0: /bills -> new
  });

  // ─── C-9 [t_cbc01a11]: live-CSS <-> shipped-DOM contract ─────────────────
  // run755/run756 caught a rule that was dead-on-arrival: FIX-1 keyed on
  // [role="tablist"] [data-state="active"], but the vendor ships bare
  // data-state="on"/"off" buttons inside a role="group" root. The active tab
  // computed #18181b on #171C2B — invisible. These pins lock BOTH sides of
  // the contract so the class of bug (CSS tuned to an imagined DOM) dies:
  // (a) the vendor DOM shape, (b) the actual globals.css selector matching it.

  it('C-9: active tab is button[data-state=on][aria-pressed] in role=group — no tablist ships', () => {
    render(<Navigation />);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByTestId('tabs').getAttribute('role')).toBe('group');
    const active = screen.getByText('New').closest('button'); // H.path='/bills' -> NEW (U5-P0)
    const inactive = screen.getByText('Home').closest('button');
    expect(active?.getAttribute('data-state')).toBe('on');
    expect(active?.getAttribute('aria-pressed')).toBe('true');
    expect(inactive?.getAttribute('data-state')).toBe('off');
    // Regression guard for the dead selectors themselves:
    expect(document.querySelector('[role="tablist"] [data-state="active"]')).toBeNull();
    expect(document.querySelector('[role="tablist"] [aria-selected="true"]')).toBeNull();
  });

  // vitest boots with cwd = repo root; import.meta.url is an http module URL
  // under jsdom, so resolve on-disk CSS/TSX against process.cwd() instead.
  // Comments are stripped (brace-free /* */ spans) so prose next to the rule
  // can never bleed into the captured selector group.
  const stripComments = (s: string): string => {
    let out = '';
    let i = 0;
    for (;;) {
      const start = s.indexOf('/*', i);
      if (start === -1) { out += s.slice(i); break; }
      out += s.slice(i, start);
      const end = s.indexOf('*/', start + 2);
      i = end === -1 ? s.length : end + 2;
    }
    return out;
  };
  const readGlobalsCss = () =>
    stripComments(
      readFileSync(path.resolve(process.cwd(), 'src/app/globals.css'), 'utf8')
        .split(String.fromCharCode(13)).join('') // CRLF-safe on autocrlf hosts
    );

  it('C-9: globals.css active-nav rule keys on the shipped contract + rose-500 token', () => {
    const rules = [...readGlobalsCss().matchAll(/([^{}]*bottom-nav-tabs[^{}]*)\{([^{}]*)\}/g)];
    // C-18 (t_56491eeb) RE-PIN: the file now ships TWO bottom-nav-tabs rules —
    // this accent rule and the container-independent padding-kill (was
    // `nav button`, which never reached the bare root mount). Narrow to the
    // accent by its data-state hook instead of assuming a singleton.
    const accent = rules.filter(([, sel]) => sel.includes('[data-state="on"]'));
    expect(accent).toHaveLength(1);
    const [, selectorText, declBlock] = accent[0];
    expect(selectorText).toContain('[data-state="on"]'); // matches what ships, not "active"
    expect(selectorText).not.toContain('tablist');
    expect(selectorText).not.toContain('aria-selected');
    // Cascade law (BATON-C-5 comment block): rule must be UNLAYERED and
    // outspecify the vendor's unlayered data-[state=on]:text-gray-900 (0,2,0).
    // class + button + attribute = (0,2,1). The file has no @layer around it.
    // C-15 (t_6e1b17b1): the rule MUST NOT key on a nav ancestor — the root
    // "/" (ModeGate) and /bill/[address] lanes mount <Navigation/> bare, and
    // the old `nav .bottom-nav-tabs ...` form left the root active tab
    // vendor-dark (#181818 on #171C2B, run774 @360/@390).
    expect(selectorText.trim()).toBe('.bottom-nav-tabs button[data-state="on"]');
    expect(selectorText).not.toMatch(/(^|[\s>+~])nav([\s>+~]|$)/);
    // Night Ledger accent: pink = action (design.css law; @theme line rose-500).
    expect(declBlock).toMatch(/var\(--color-rose-500\)/);
  });

  it('C-9: the shipped selector functionally matches EXACTLY the active tab per route', () => {
    // (protected)/layout.tsx wraps <Navigation/> in <nav> (DEF-4 pin) — mirror
    // that shell so the nav-scoped selector is exercised as it is in prod.
    expect(readFileSync(path.resolve(process.cwd(), 'src/app/(protected)/layout.tsx'), 'utf8'))
      .toContain('<nav');
    const selector = [...readGlobalsCss().matchAll(/([^{}]*bottom-nav-tabs[^{}]*)\{[^{}]*\}/g)]
      .map((m) => m[1].trim())
      // C-18 RE-PIN: exclude the padding-kill rule — the accent singleton is
      // the only bottom-nav-tabs selector that must match exactly one node.
      .filter((sel) => sel.includes('[data-state="on"]'));
    expect(selector).toHaveLength(1);
    const cases: [string, string][] = [
      ['/', 'Home'],
      ['/bills', 'New'], // U5-P0: /bills highlights NEW (My Splits world)
      ['/create', 'New'],
      ['/save', 'Save'],
      ['/learn', 'Learn'],
      ['/proofs', 'Home'], // Wave U2: subpage — Home stays lit
      ['/explorer', 'Home'],
      ['/profile', 'Profile'],
    ];
    for (const [path, activeLabel] of cases) {
      H.path = path;
      cleanup();
      render(
        <nav className="fixed bottom-0">
          <Navigation />
        </nav>
      );
      const hit = Array.from(document.querySelectorAll(selector[0]));
      expect(hit).toHaveLength(1); // exactly one accent-painted tab
      expect(hit[0].getAttribute('data-state')).toBe('on');
      expect(hit[0].textContent).toBe(activeLabel);
    }

    // C-15 (t_6e1b17b1): the root "/" (ModeGate) and /bill/[address] lanes
    // mount <Navigation /> with NO <nav> wrapper. The selector must paint the
    // active tab there too — the nav-ancestor-scoped C-9 form did not, and
    // prod measured the root Home tab at #181818-on-#171C2B (run774).
    // Route "/" matches no TAB_ROUTES, so derivation falls back to Home.
    H.path = '/';
    cleanup();
    render(<Navigation />);
    const bareHits = Array.from(document.querySelectorAll(selector[0]));
    expect(bareHits).toHaveLength(1);
    expect(bareHits[0].getAttribute('data-state')).toBe('on');
    expect(bareHits[0].textContent).toBe('Home');
  });

  // ─── C-18 [t_56491eeb]: padding-kill must reach the BARE root mount ──────
  // run785 prod @594757a: root "/" leaf label span measured cw46 < sw50,
  // "Explorer" ellipsised to "Explo..." at 360px (vision r785_root360_nav.jpg),
  // while every WRAPPED tab route stayed clean — the CTA base rule's
  // padding-inline:1rem leak was killed by C-11 under a `nav button` ancestor
  // selector, and the root ModeGate lane mounts <Navigation/> with no <nav>.
  it('C-18: globals.css padding-kill keys on .bottom-nav-tabs, not a nav ancestor', () => {
    const rules = [...readGlobalsCss().matchAll(/([^{}]*bottom-nav-tabs[^{}]*)\{([^{}]*)\}/g)];
    const pad = rules.filter(([, sel]) => !sel.includes('[data-state="on"]'));
    expect(pad).toHaveLength(1); // exactly one kill rule; it lives in this hook family
    const [, selectorText, declBlock] = pad[0];
    expect(selectorText.trim()).toBe(
      '.bottom-nav-tabs button:not([data-tap-tight]):not([data-cta])'
    );
    expect(selectorText).not.toMatch(/(^|[\s>+~])nav([\s>+~]|$)/);
    expect(declBlock).toMatch(/padding-inline:\s*0\s*;/);
    // Cascade order: the kill must FOLLOW the CTA base rule (0,2,1) it beats —
    // first `padding-inline: 1rem` occurrence is that rule's declaration.
    const css = readGlobalsCss();
    expect(css.indexOf('.bottom-nav-tabs button:not([data-tap-tight])')).toBeGreaterThan(
      css.indexOf('padding-inline: 1rem')
    );
  });

  it('C-18: bare mount (root "/" ModeGate shape) — padding rule hits all 4 tab buttons', () => {
    const selector = [...readGlobalsCss().matchAll(/([^{}]*bottom-nav-tabs[^{}]*)\{[^{}]*\}/g)]
      .map((m) => m[1].trim())
      .filter((sel) => !sel.includes('[data-state="on"]'));
    expect(selector).toHaveLength(1);
    H.path = '/'; // route "/" matches no TAB_ROUTES -> Home-active, bare shell
    cleanup();
    render(<Navigation />);
    expect(document.querySelectorAll('nav')).toHaveLength(0); // the bare-lane shape
    const hits = Array.from(document.querySelectorAll(selector[0]));
    // Mock vendor root ships 4 real TabItem buttons + 4 synthetic tap drivers;
    // the contract that matters: EVERY real tab button is padding-killed bare.
    for (const label of ['Home', 'Save', 'New', 'Learn', 'Profile'])
      expect(hits).toContain(screen.getByText(label).closest('button'));
    for (const el of hits) expect(el.tagName).toBe('BUTTON');
  });

  it('every tab carries the 48px touch floor (BATON-C-3 [t_6fcccd4a])', () => {
    // Live CDP sweep measured the tab buttons at 88x41 — under WCAG 44 and
    // Material 48. The ui-kit TabItem is intrinsic-height, so the floor must
    // ride in via each TabItem's className. min-h-12 = 48px. C-9 re-pin: the
    // mock now renders the vendor shape, so the floor lives on the BUTTON.
    render(<Navigation />);
    for (const label of ['Home', 'Save', 'New', 'Learn', 'Profile']) {
      const btn = screen.getByText(label).closest('button');
      expect(btn).not.toBeNull();
      expect((btn as HTMLElement).className).toContain('min-h-12');
    }
  });
});
