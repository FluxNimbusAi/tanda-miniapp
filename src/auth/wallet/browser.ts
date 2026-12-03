/* M6 P1: browser EIP-1193 sign-in lane. Rides the EXACT credentials contract
   authorizeWallet already verifies (server-minted nonce pair via /api/auth/nonce,
   EIP-4361 message, personal_sign, verifySiweMessage binds identity to the
   RECOVERED signer). No new authority, no new secret surface, no MiniKit inside
   World App — AuthButton routes here only when the probe says eip1193. */
import { signIn } from "next-auth/react";
import { TARGET_CHAIN, ensureTargetChain, walletErrorCopy, type Eip1193Provider } from "@/lib/wallet";
import { safeRedirect } from "@/lib/inviteLink";

type EthWindow = Window & { ethereum?: Eip1193Provider };

const isoDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

export const browserWalletAuth = async (opts?: { redirectTo?: string }): Promise<void> => {
  const w: EthWindow | undefined = typeof window === "undefined" ? undefined : window;
  const eth = w?.ethereum;
  if (!eth || typeof eth.request !== "function") {
    throw new Error("No browser wallet detected here. Open TandaBill inside World App instead.");
  }
  const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
  if (!accounts?.length) throw new Error("Wallet permission was declined.");
  const address = accounts[0];

  // Same chain law as the connect-preview lane: target-chain-or-prompt,
  // never silent (TARGET_CHAIN is profile-derived, #241).
  await ensureTargetChain(eth);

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
    `Expiration Time: ${isoDays(7)}`,
    `Not Before: ${isoDays(-1)}`,
  ].join("\n");

  const signature = (await eth.request({
    method: "personal_sign",
    params: [message, address],
  })) as string;

  const res = await signIn("credentials", {
    redirect: false,
    nonce: pair.nonce,
    signedNonce: pair.signedNonce,
    finalPayloadJson: JSON.stringify({ status: "success", address, message, signature }),
  });
  if (res?.error) {
    throw new Error(walletErrorCopy(new Error(res.error)));
  }
  const candidate =
    opts?.redirectTo ?? new URLSearchParams(w.location.search).get("redirect") ?? undefined;
  const redirectTo = candidate !== undefined && safeRedirect(candidate) ? candidate : "/home";
  w.location.assign(redirectTo);
};
