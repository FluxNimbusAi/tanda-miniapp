// @vitest-environment jsdom
// ENGINE-81a goldens (t_7399f9ce): connect state machine, wrong-network guard,
// EIP-6963 dedupe, bill-state display via /api/bills-for, and the READ-ONLY
// posture law (no signing method may ever be requested — Flux ruling: write
// path proves on testnet before any leg).
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const ADDR = '0x98D2389C44438DA07D603a148239E706892497D7';
const SEPOLIA_HEX = '0xaa36a7'; // 11155111 canonical (Flux ruling 2026-11-28: UX target = Sepolia)
const SIGN_METHODS = ['eth_sendTransaction', 'personal_sign', 'eth_signTypedData_v4', 'eth_sign', 'wallet_sendTransaction'];

// viem module mock: keep formatUnits real where trivial, fake only the client.
vi.mock('viem', async (importOriginal) => {
  const orig = await importOriginal<typeof import('viem')>();
  return { ...orig, createPublicClient: () => ({ getBalance: async () => "11200000000" }) };
});

function makeProvider(opts: { chainId?: string; switchTo?: string; switchError?: number; rejectFirstSwitch?: boolean } = {}) {
  const methods: string[] = [];
  const calls: Array<{ method: string; params?: unknown }> = [];
  const handlers: Record<string, (p: unknown) => void> = {};
  let chainId = opts.chainId ?? SEPOLIA_HEX;
  let switchAttempts = 0;
  const provider = {
    request: vi.fn(async ({ method, params }: { method: string; params?: unknown }) => {
      methods.push(method);
      calls.push({ method, params });
      switch (method) {
        case 'eth_requestAccounts': return [ADDR];
        case 'eth_accounts': return [ADDR];
        case 'eth_chainId': return chainId;
        case 'wallet_switchEthereumChain':
          switchAttempts += 1;
          if (opts.switchError) throw Object.assign(new Error('unknown chain'), { code: opts.switchError });
          if (opts.rejectFirstSwitch && switchAttempts === 1) throw Object.assign(new Error('user rejected'), { code: 4001 });
          chainId = opts.switchTo ?? SEPOLIA_HEX;
          return null;
        case 'wallet_addEthereumChain':
          chainId = (params as { 0: { chainId: string } })[0].chainId;
          return null;
        default: throw new Error(`unmocked: ${method}`);
      }
    }),
    on: (event: string, fn: (p: unknown) => void) => { handlers[event] = fn; },
    __methods: methods,
    __calls: calls,
  };
  return provider;
}

function announce(win: Window, name: string, rdns: string, uuid: string, provider: ReturnType<typeof makeProvider>) {
  const detail = { info: { rdns, uuid, name }, provider };
  const dispatch = () => win.dispatchEvent(Object.assign(new Event('eip6963:announceProvider'), { detail }));
  win.addEventListener('eip6963:requestProvider', dispatch, { once: true });
}

async function renderPanel() {
  const { default: WalletConnect } = await import('@/components/WalletConnect');
  render(<WalletConnect />);
  await waitFor(() => expect(screen.getByTestId('wallet-connect')).toBeInTheDocument());
}

beforeEach(() => {
  // Deterministic bills-for: no test ever touches a real network; the
  // default stub answers the house degradation shape (empty list, 200).
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ address: ADDR, bills: [], count: 0 }) })));
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetModules(); });

describe('ENGINE-81a wallet connect', () => {
  it('golden-1: idle state shows connect section, chain chip, and no-wallet placeholder', async () => {
    await renderPanel();
    expect(screen.getByTestId('wallet-chain-chip').textContent).toContain('Sepolia');
    await waitFor(() => expect(screen.getByTestId('wallet-connect-none')).toBeInTheDocument());
  });

  it('golden-2: EIP-6963 announce appears once, duplicates deduped by rdns|uuid', async () => {
    const p = makeProvider();
    announce(window, 'MetaMask', 'io.metamask', 'u1', p as never);
    announce(window, 'MetaMask', 'io.metamask', 'u1', p as never); // exact duplicate
    await renderPanel();
    await waitFor(() => expect(screen.getAllByTestId('wallet-provider-io-metamask').length).toBe(1));
  });

  it('golden-3: connect on target chain shows short address + balance, and NEVER touches a signing method', async () => {
    const p = makeProvider({ chainId: SEPOLIA_HEX });
    announce(window, 'MetaMask', 'io.metamask', 'u1', p as never);
    await renderPanel();
    fireEvent.click(await screen.findByTestId('wallet-provider-io-metamask'));
    await waitFor(() => expect(screen.getByTestId('wallet-address').textContent).toBe('0x98D2…97D7'));
    expect(screen.getByTestId('wallet-balance').textContent).toContain('ETH');
    expect(screen.getByTestId('wallet-chain-ok')).toBeInTheDocument();
    expect(p.__methods.filter((m) => SIGN_METHODS.includes(m))).toEqual([]);
  });

  it('golden-4: wrong network (user rejected switch) raises guard; switch button sends wallet_switchEthereumChain 0xaa36a7 and clears it', async () => {
    const p = makeProvider({ chainId: '0x1', rejectFirstSwitch: true });
    announce(window, 'MetaMask', 'io.metamask', 'u1', p as never);
    await renderPanel();
    fireEvent.click(await screen.findByTestId('wallet-provider-io-metamask'));
    await waitFor(() => expect(screen.getByTestId('wallet-network-guard')).toBeInTheDocument());
    expect(screen.getByTestId('wallet-address').textContent).toBe('0x98D2…97D7'); // still connected, guarded
    fireEvent.click(screen.getByTestId('wallet-switch'));
    await waitFor(() => expect(screen.queryByTestId('wallet-network-guard')).toBeNull());
    const sws = p.__calls.filter((c) => c.method === 'wallet_switchEthereumChain');
    expect(sws.length).toBe(2); // one during connect (rejected), one from the button
    expect(sws[0].params).toEqual([{ chainId: SEPOLIA_HEX }]);
  });

  it('golden-5: 4902 on switch falls through to wallet_addEthereumChain with target payload', async () => {
    const p = makeProvider({ chainId: '0x1', switchError: 4902 });
    announce(window, 'MetaMask', 'io.metamask', 'u1', p as never);
    await renderPanel();
    fireEvent.click(await screen.findByTestId('wallet-provider-io-metamask'));
    // initial ensureTargetChain already hit 4902 -> add path during connect
    await waitFor(() => expect(screen.getByTestId('wallet-address').textContent).toBe('0x98D2…97D7'));
    const add = p.__calls.find((c) => c.method === 'wallet_addEthereumChain') as { params: [{ chainId: string; rpcUrls: string[] }] } | undefined;
    expect(add).toBeTruthy();
    expect(add!.params[0].chainId).toBe(SEPOLIA_HEX);
    expect(add!.params[0].rpcUrls[0]).toContain('sepolia');
    expect(screen.queryByTestId('wallet-network-guard')).toBeNull();
  });

  it('golden-6: bill-state rows render from /api/bills-for after connect', async () => {
    const B1 = '0xBBBBbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb0001';
    const B2 = '0xCCCCcccccccccccccccccccccccccccccccc0002';
    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({
        address: ADDR, count: 2,
        bills: [
          { bill_id: B1, status: 'executed', amount_units: '2500000', tx_hash: '0xdead' },
          { bill_id: B2, status: 'initiated', amount_units: null, tx_hash: '0xbeef' },
        ],
      }),
    })));
    const p = makeProvider({ chainId: SEPOLIA_HEX });
    announce(window, 'MetaMask', 'io.metamask', 'u1', p as never);
    await renderPanel();
    fireEvent.click(await screen.findByTestId('wallet-provider-io-metamask'));
    await waitFor(() => expect(screen.getByTestId(`wallet-bill-status-${B1}`).textContent).toBe('executed'));
    expect(screen.getByTestId(`wallet-bill-status-${B2}`).textContent).toBe('initiated');
    expect(screen.queryByTestId('wallet-bills-empty')).toBeNull();
  });

  it('golden-7: bills-for failure degrades to honest empty, never an error state', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down'); }));
    const p = makeProvider({ chainId: SEPOLIA_HEX });
    announce(window, 'MetaMask', 'io.metamask', 'u1', p as never);
    await renderPanel();
    fireEvent.click(await screen.findByTestId('wallet-provider-io-metamask'));
    await waitFor(() => expect(screen.getByTestId('wallet-bills-empty')).toBeInTheDocument());
    expect(screen.queryByTestId('wallet-error')).toBeNull();
  });

  // C-13 (t_5bad92b7): WALLET GATE deeplink fallback — the "Preview only —
  // signing happens inside World App" copy must ship as a tappable universal
  // link OUTSIDE World App, and vanish inside it (window.WorldApp set).
  it('golden-8: outside WA the idle card carries the Open-in-WA universal link', async () => {
    await renderPanel();
    const a = await screen.findByTestId('wallet-open-in-wa');
    expect(a).toHaveAttribute(
      'href',
      'https://world.org/mini-app?app_id=app_d3f03e8bce15b7c4580069bf4ea882c2&path=%2Fhome',
    );
    expect(a.className).toContain('min-h-[44px]');
    expect(a.textContent).toContain('Open in World App');
  });

  it('golden-9: inside WA (window.WorldApp) the fallback link is NOT rendered', async () => {
    (window as { WorldApp?: unknown }).WorldApp = {};
    try {
      await renderPanel();
      await screen.findByTestId('wallet-minikit-cta'); // inside WA: ONLY World Wallet
      expect(screen.queryByTestId('wallet-open-in-wa')).toBeNull();
      expect(screen.queryByTestId('eip6963-preview')).toBeNull(); // no provider hunting in-app
    } finally {
      delete (window as { WorldApp?: unknown }).WorldApp;
    }
  });


});

describe('ENGINE-81a env-driven target chain (Flux ruling 2026-11-28)', () => {
  const load = async () => { const m = await import('@/lib/wallet'); return m; };
  it('default with no env = canonical Sepolia 11155111', async () => {
    vi.resetModules(); delete process.env.TARGET_CHAIN; delete process.env.NEXT_PUBLIC_TARGET_CHAIN;
    const { TARGET_CHAIN, PORTAL_CHAIN_ID } = await load();
    expect(TARGET_CHAIN.id).toBe(11155111);
    expect(TARGET_CHAIN.hex).toBe('0xaa36a7');
    expect(TARGET_CHAIN.shortName).toBe('Sepolia');
    expect(PORTAL_CHAIN_ID).toBe(4801); // portal leg documented, never the UX default
  });
  it('shorthand "1115" normalizes to 11155111 (no chain 1115 exists)', async () => {
    vi.resetModules(); process.env.TARGET_CHAIN = '1115';
    const { TARGET_CHAIN } = await load();
    expect(TARGET_CHAIN.id).toBe(11155111);
    delete process.env.TARGET_CHAIN;
  });
  it('explicit portal override 4801 resolves World Chain Test meta', async () => {
    vi.resetModules(); process.env.TARGET_CHAIN = '4801';
    const { TARGET_CHAIN } = await load();
    expect(TARGET_CHAIN.id).toBe(4801);
    expect(TARGET_CHAIN.hex).toBe('0x12c1');
    expect(TARGET_CHAIN.shortName).toBe('World Test');
    delete process.env.TARGET_CHAIN;
  });
});
