import {
  collectProviders,
  type AnnouncedProvider,
  type Eip1193Provider,
} from "@/lib/wallet";

export const PREFERRED_RDNS_KEY = "tanda:preferred-wallet-rdns";
export const PREFERRED_WALLET_NAME_KEY = "tanda:preferred-wallet-name";
export const PREFERRED_SESSION_WALLET_KEY = "tanda:preferred-session-wallet";

export function rememberPreferredRdns(rdns: string, walletName?: string): void {
  if (!rdns || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PREFERRED_RDNS_KEY, rdns);
    if (walletName && walletName.trim().length > 0) {
      window.sessionStorage.setItem(PREFERRED_WALLET_NAME_KEY, walletName.trim());
    }
  } catch {
    /* private/sandboxed storage: non-fatal */
  }
}

export function rememberPreferredSessionWallet(address: string | null | undefined): void {
  if (typeof window === "undefined") return;
  try {
    const trimmed = typeof address === "string" ? address.trim() : "";
    if (/^0x[0-9a-fA-F]{40}$/.test(trimmed)) {
      window.sessionStorage.setItem(PREFERRED_SESSION_WALLET_KEY, trimmed);
    } else {
      window.sessionStorage.removeItem(PREFERRED_SESSION_WALLET_KEY);
    }
  } catch {
    /* non-fatal */
  }
}

export function readPreferredRdns(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.sessionStorage.getItem(PREFERRED_RDNS_KEY);
    return val && val.trim().length > 0 ? val.trim() : null;
  } catch {
    return null;
  }
}

export function readPreferredWalletName(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.sessionStorage.getItem(PREFERRED_WALLET_NAME_KEY);
    return val && val.trim().length > 0 ? val.trim() : null;
  } catch {
    return null;
  }
}

export function readPreferredSessionWallet(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.sessionStorage.getItem(PREFERRED_SESSION_WALLET_KEY);
    const trimmed = val?.trim() ?? "";
    return /^0x[0-9a-fA-F]{40}$/.test(trimmed) ? trimmed : null;
  } catch {
    return null;
  }
}

export function clearPreferredRdns(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(PREFERRED_RDNS_KEY);
    window.sessionStorage.removeItem(PREFERRED_WALLET_NAME_KEY);
    window.sessionStorage.removeItem(PREFERRED_SESSION_WALLET_KEY);
  } catch {
    /* non-fatal */
  }
}

export async function listBrowserWallets(
  win: (Window & { ethereum?: Eip1193Provider }) | undefined = typeof window === "undefined"
    ? undefined
    : (window as Window & { ethereum?: Eip1193Provider }),
): Promise<AnnouncedProvider[]> {
  if (!win) return [];
  const list = await collectProviders(win).catch(() => [] as AnnouncedProvider[]);
  if (list.length === 0 && win.ethereum && typeof win.ethereum.request === "function") {
    return [
      {
        rdns: "legacy.window.ethereum",
        uuid: "legacy.window.ethereum",
        name: "Browser Wallet",
        provider: win.ethereum,
      },
    ];
  }
  return list;
}

async function readAuthorizedAccounts(
  provider: Eip1193Provider,
  timeoutMs = 400,
): Promise<string[]> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const accounts = await Promise.race([
      provider.request({ method: "eth_accounts" }) as Promise<unknown>,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    return Array.isArray(accounts)
      ? accounts.filter((a): a is string => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a))
      : [];
  } catch {
    return [];
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/**
 * Resolve the single deterministic browser wallet provider using EIP-6963
 * discovery + session RDNS & signed-in signer pinning, avoiding legacy multi-injector races.
 */
export async function resolveBrowserProvider(
  win: (Window & { ethereum?: Eip1193Provider }) | undefined = typeof window === "undefined"
    ? undefined
    : (window as Window & { ethereum?: Eip1193Provider }),
  expectedAccount?: string | null,
): Promise<AnnouncedProvider | null> {
  const list = await listBrowserWallets(win);
  if (list.length === 0) return null;
  if (list.length === 1) return list[0];

  const preferred = readPreferredRdns();
  if (preferred) {
    const pinned = list.find((p) => p.rdns === preferred);
    if (pinned) return pinned;
  }

  const probeResults = await Promise.all(
    list.map(async (p) => ({
      provider: p,
      accounts: await readAuthorizedAccounts(p.provider),
    })),
  );
  const target = (expectedAccount ?? readPreferredSessionWallet())?.toLowerCase() ?? null;
  if (target) {
    const matched = probeResults.find((r) =>
      r.accounts.some((a) => a.toLowerCase() === target),
    );
    if (matched) return matched.provider;
  }
  const active = probeResults.find((r) => r.accounts.length > 0);
  if (active) return active.provider;

  return list.find((p) => p.rdns !== "legacy.window.ethereum") ?? list[0];
}
