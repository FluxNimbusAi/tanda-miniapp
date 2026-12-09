import {
  collectProviders,
  type AnnouncedProvider,
  type Eip1193Provider,
} from "@/lib/wallet";

export const PREFERRED_RDNS_KEY = "tanda:preferred-wallet-rdns";
export const PREFERRED_WALLET_NAME_KEY = "tanda:preferred-wallet-name";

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

export function clearPreferredRdns(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(PREFERRED_RDNS_KEY);
    window.sessionStorage.removeItem(PREFERRED_WALLET_NAME_KEY);
  } catch {
    /* non-fatal */
  }
}

async function hasAuthorizedAccounts(
  provider: Eip1193Provider,
  timeoutMs = 400,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const accounts = await Promise.race([
      provider.request({ method: "eth_accounts" }) as Promise<unknown>,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    return Array.isArray(accounts) && accounts.length > 0;
  } catch {
    return false;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/**
 * Resolve the single deterministic browser wallet provider using EIP-6963
 * discovery + session RDNS pinning, avoiding legacy multi-injector races.
 */
export async function resolveBrowserProvider(
  win: (Window & { ethereum?: Eip1193Provider }) | undefined = typeof window === "undefined"
    ? undefined
    : (window as Window & { ethereum?: Eip1193Provider }),
): Promise<AnnouncedProvider | null> {
  if (!win) return null;
  const list = await collectProviders(win).catch(() => [] as AnnouncedProvider[]);
  if (list.length === 0) {
    if (win.ethereum && typeof win.ethereum.request === "function") {
      return {
        rdns: "legacy.window.ethereum",
        uuid: "legacy.window.ethereum",
        name: "Browser Wallet",
        provider: win.ethereum,
      };
    }
    return null;
  }
  if (list.length === 1) return list[0];

  const preferred = readPreferredRdns();
  if (preferred) {
    const pinned = list.find((p) => p.rdns === preferred);
    if (pinned) return pinned;
  }

  const authorized = await Promise.all(
    list.map(async (p) => ((await hasAuthorizedAccounts(p.provider)) ? p : null)),
  );
  const active = authorized.find((p) => p !== null);
  if (active) return active;

  return list.find((p) => p.rdns !== "legacy.window.ethereum") ?? list[0];
}
