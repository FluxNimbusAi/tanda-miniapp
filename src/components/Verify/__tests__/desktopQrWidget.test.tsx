// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

const H = vi.hoisted(() => ({
  capability: 'eip1193' as 'worldapp' | 'eip1193' | 'plain',
  widgetProps: null as Record<string, unknown> | null,
}));

vi.mock('@/lib/capability', () => ({
  probeCapability: () => H.capability,
  NO_DEAD_BUTTONS: true,
}));

vi.mock('@worldcoin/idkit', () => ({
  IDKit: { request: vi.fn() },
  orbLegacy: vi.fn((o: { signal?: string }) => ({ type: 'OrbLegacy', ...o })),
  proofOfHuman: vi.fn((o: { signal?: string }) => ({ type: 'ProofOfHuman', ...o })),
  IDKitRequestWidget: (props: Record<string, unknown>) => {
    H.widgetProps = props;
    if (!props.open) return null;
    return (
      <div data-testid="mock-idkit-qr-modal" data-action={String(props.action)}>
        <button
          type="button"
          data-testid="mock-idkit-qr-complete"
          onClick={async () => {
            const fakeResult = {
              protocol_version: '4.0',
              nonce: (props.rp_context as { nonce: string }).nonce,
              action: String(props.action),
              responses: [{ nullifier: '0x' + '9'.repeat(64), signal_hash: '0x1234' }],
            };
            try {
              if (typeof props.handleVerify === 'function') {
                await (props.handleVerify as (r: unknown) => Promise<void>)(fakeResult);
              }
              await (props.onSuccess as (r: unknown) => void)(fakeResult);
            } catch {
              await (props.onError as (c: string) => void)?.('generic_error');
            }
          }}
        >
          Simulate Phone Scan
        </button>
        <button
          type="button"
          data-testid="mock-idkit-qr-close"
          onClick={() => (props.onOpenChange as (v: boolean) => void)(false)}
        >
          Close QR
        </button>
      </div>
    );
  },
}));

vi.mock('@worldcoin/mini-apps-ui-kit-react', () => ({
  Button: ({
    onClick,
    children,
    disabled,
  }: {
    onClick?: () => void;
    children?: ReactNode;
    disabled?: boolean;
  }) => (
    <button type="button" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  ),
  LiveFeedback: ({
    label,
    state,
    children,
  }: {
    label: Record<string, string>;
    state?: string;
    children?: ReactNode;
  }) => (
    <div data-testid="live-feedback" data-state={state ?? 'idle'}>
      {children}
      {state ? <span data-testid="feedback-label">{label[state]}</span> : null}
    </div>
  ),
}));

import { Verify } from '@/components/Verify';
import { WorldIdVerifyCard } from '@/components/WorldIdVerifyCard';
import { PORTAL_RP_ID } from '@/lib/portalAnchors';

describe('Category 3D — World ID v4 Desktop QR Widget & Verification Readiness', () => {
  beforeEach(() => {
    H.capability = 'eip1193';
    H.widgetProps = null;
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('opens IDKitRequestWidget QR modal on desktop, verifies proof on server, and marks WorldIdVerifyCard verified without 90s hang', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/rp-signature') {
          return new Response(
            JSON.stringify({
              rp_id: PORTAL_RP_ID,
              sig: '0xsig_desktop',
              nonce: 'nonce_desktop_1',
              created_at: 100,
              expires_at: 9999999999,
            }),
            { status: 200 },
          );
        }
        if (url === '/api/verify-proof') {
          return new Response(
            JSON.stringify({ success: true, granted: false, alreadyVerified: false }),
            { status: 200 },
          );
        }
        throw new Error(`unexpected fetch: ${url}`);
      }),
    );

    render(<WorldIdVerifyCard />);

    expect(screen.getByTestId('profile-worldid-desktop-hint')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /verify with world id/i }));

    const modal = await screen.findByTestId('mock-idkit-qr-modal');
    expect(modal).toHaveAttribute('data-action', 'tanda_bill_settlement');
    expect(H.widgetProps?.allow_legacy_proofs).toBe(true);

    fireEvent.click(screen.getByTestId('mock-idkit-qr-complete'));

    await waitFor(() => {
      expect(screen.getByTestId('profile-worldid-verify').textContent).toContain('Verified Human ✓');
    });
  });

  it('cancelling desktop QR modal resets cleanly instead of hanging and surfaces 401 wallet sign-in guidance', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            rp_id: PORTAL_RP_ID,
            sig: '0xsig_cancel',
            nonce: 'nonce_cancel',
            created_at: 100,
            expires_at: 9999999999,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 }));

    vi.stubGlobal('fetch', fetchMock);

    const onVerified = vi.fn();
    render(<Verify action="tanda_bill_settlement" onVerified={onVerified} />);

    fireEvent.click(screen.getByRole('button', { name: /verify with world id/i }));
    await screen.findByTestId('mock-idkit-qr-modal');

    // Close modal -> immediate clean cancel reset
    fireEvent.click(screen.getByTestId('mock-idkit-qr-close'));
    await waitFor(() => {
      expect(screen.queryByTestId('mock-idkit-qr-modal')).toBeNull();
      expect(onVerified).toHaveBeenCalledWith(false);
    });
    expect(screen.getByRole('status').textContent).toMatch(/cancelled/i);

    // Retry while signed out (401) -> clear sign-in guidance
    fireEvent.click(screen.getByRole('button', { name: /verify with world id/i }));
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toMatch(/Sign in with your wallet first/i);
    });
  });
});
