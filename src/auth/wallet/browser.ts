/* M6 P1: browser EIP-1193 sign-in lane. Rides the EXACT credentials contract
   authorizeWallet already verifies (server-minted nonce pair via /api/auth/nonce,
   EIP-4361 message, personal_sign, verifySiweMessage binds identity to the
   RECOVERED signer). No new authority, no new secret surface, no MiniKit inside
   World App - AuthButton routes here only when the probe says eip1193. */
import { signIn } from "next-auth/react";
import { getAddress, stringToHex } from "viem";
import { TARGET_CHAIN, ensureTargetChain, walletErrorCopy, type Eip1193Provider } from "@/lib/wallet";
import {
  rememberPreferredRdns,
  rememberPreferredSessionWallet,
  resolveBrowserProvider,
} from "@/lib/preferredWallet";
import { safeRedirect } from "@/lib/inviteLink";

type EthWindow = Window & { ethereum?: Eip1193Provider };

const isoDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

export const browserWalletAuth = async (opts?: {
  redirectTo?: string;
  /** U6-A (owner 12-14, item 4): an EXPLICIT EIP-6963 choice from the
   *  Profile picker. When present it WINS over the preferred-wallet
   *  resolver - a user holding several extensions picks which one signs. */
  provider?: Eip1193Provider;
  rdns?: string;
  name?: string;
}): Promise<void> => {
  const w: EthWindow | undefined = typeof window === "undefined" ? undefined : window;
  const chosen = opts?.provider
    ? { provider: opts.provider, rdns: opts.rdns, name: opts.name }
    : w
      ? await resolveBrowserProvider(w)
      : null;
  const eth = chosen?.provider ?? w?.ethereum;
  if (!w || !eth || typeof eth.request !== "function") {
    throw new Error("No browser wallet detected here. Open TandaBill inside World App instead.");
  }
  const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
  if (!accounts?.length) throw new Error("Wallet permission was declined.");
  if (chosen?.rdns) rememberPreferredRdns(chosen.rdns, chosen.name ?? "Browser wallet");
  const address = getAddress(accounts[0]);

  // Same chain law as the connect-preview lane when supported; skip safely for
  // off-chain SIWE if an injected mobile shim rejects wallet_addEthereumChain.
  try {
    await ensureTargetChain(eth);
  } catch (err) {
    console.warn("[auth] chain switch skipped for off-chain SIWE", err);
  }

  const pair = await fetch("/api/auth/nonce", { cache: "no-store" }).then((r) => {
    if (!r.ok) throw new Error("Could not start sign-in. Please try again.");
    return r.json() as Promise<{ nonce: string; signedNonce: string }>;
  });

  const statement = `Authenticate (${crypto.randomUUID().replace(/-/g, "")}).`;
  const message = [
    `${w.location.host} wants you to sign in with your Ethereum account:`,
    address,
    "",
    statement,
    "",
    `URI: ${w.location.origin}`,
    "Version: 1",
    `Chain ID: ${TARGET_CHAIN.id}`,
    `Nonce: ${pair.nonce}`,
    `Issued At: ${new Date().toISOString()}`,
    `Expiration Time: ${new Date(Date.now() + 15 * 60 * 1000).toISOString()}`,
    `Not Before: ${isoDays(-1)}`,
  ].join("\n");

  let signature: string;
  try {
    signature = (await eth.request({
      method: "personal_sign",
      params: [stringToHex(message), address],
    })) as string;
  } catch (err) {
    const code = (err as { code?: number })?.code;
    if (
      code === 4001 ||
      /user rejected|rejected|denied|cancel/i.test(
        err instanceof Error ? err.message : String(err ?? ""),
      )
    ) {
      throw err;
    }
    signature = (await eth.request({
      method: "personal_sign",
      params: [message, address],
    })) as string;
  }

  const res = await signIn("credentials", {
    redirect: false,
    nonce: pair.nonce,
    signedNonce: pair.signedNonce,
    finalPayloadJson: JSON.stringify({ status: "success", address, message, signature }),
  });
  if (!res || res.error || res.ok === false) {
    throw new Error(walletErrorCopy(new Error(res?.error ?? 'Sign-in failed.')));
  }
  rememberPreferredSessionWallet(address);
  const candidate =
    opts?.redirectTo ?? new URLSearchParams(w.location.search).get("redirect") ?? undefined;
  const redirectTo = candidate !== undefined && safeRedirect(candidate) ? candidate : "/";
  if (w.location.pathname + w.location.search === redirectTo) {
    if (typeof w.location.reload === "function") {
      w.location.reload();
    } else {
      w.location.assign(redirectTo);
    }
  } else {
    w.location.assign(redirectTo);
  }
};
