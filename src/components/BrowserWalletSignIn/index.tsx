"use client";
// U6-A (owner 12-14, item 4): PROFILE desktop browser-wallet sign-in — the
// EIP-6963 MULTI-wallet picker. AuthButton's single "Sign in with browser
// wallet" leg resolves ONE preferred wallet; this panel lists every announced
// provider so a user holding several extensions picks which one signs.
//
// Signing rides the UNCHANGED browserWalletAuth lane: server-minted nonce
// pair (/api/auth/nonce, HMAC-signed) -> EIP-4361 SIWE message (host, address,
// statement, URI, Chain ID 0x1e0/480, Nonce, Issued/Expiration/Not-Before)
// -> personal_sign -> credentials signIn. Chain switching to TARGET_CHAIN
// (0x1e0) is best-effort inside browserWalletAuth (off-chain SIWE never
// hard-depends on the wallet's chain). Every failure surfaces inline via
// role="alert" — no dead text, no silent dead-ends.
import { useEffect, useState } from "react";
import { browserWalletAuth } from "@/auth/wallet/browser";
import {
  collectProviders,
  walletErrorCopy,
  type AnnouncedProvider,
} from "@/lib/wallet";

export function BrowserWalletSignIn({ redirectTo }: { redirectTo?: string }) {
  const [providers, setProviders] = useState<AnnouncedProvider[]>([]);
  const [probed, setProbed] = useState(false);
  const [phase, setPhase] = useState<"idle" | "pending" | "success" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void collectProviders(window).then((list) => {
      if (!cancelled) {
        setProviders(list);
        setProbed(true);
      }
    });
    return () => { cancelled = true; };
  }, []);

  const hasInjected =
    typeof window !== "undefined" &&
    (window as { ethereum?: unknown }).ethereum != null;

  const run = async (chosen?: AnnouncedProvider) => {
    setPhase("pending");
    setError(null);
    try {
      await browserWalletAuth({
        redirectTo,
        provider: chosen?.provider,
        rdns: chosen?.rdns,
        name: chosen?.name,
      });
      setPhase("success");
    } catch (err) {
      console.error("Browser wallet sign-in failed", err);
      setError(walletErrorCopy(err));
      setPhase("error");
    }
  };

  // While probing, render nothing (identical SSR/client first paint).
  if (!probed) return null;

  // No EIP-6963 announcements AND no injected shim: dead end — say so and
  // offer the World App lane (the install fallback), never a silent void.
  if (providers.length === 0 && !hasInjected) {
    return (
      <section
        data-testid="browser-wallet-signin"
        className="w-full rounded-xl border border-line bg-surface p-4"
      >
        <p className="text-sm font-medium text-foreground">MetaMask &amp; EVM browser wallet sign-in</p>
        <p className="mt-1 text-xs text-neutral-400" data-testid="browser-wallet-none">
          No browser wallet detected on this device. Use the World App launch
          option or QR code to open TandaBill on mobile without leaving your browser.
        </p>
      </section>
    );
  }

  const choices: { key: string; label: string; chosen?: AnnouncedProvider }[] =
    providers.map((p) => ({ key: p.uuid, label: p.name, chosen: p }));
  if (choices.length === 0 && hasInjected) {
    choices.push({ key: "injected", label: "MetaMask / Browser Wallet", chosen: undefined });
  }

  return (
    <section
      data-testid="browser-wallet-signin"
      className="w-full rounded-xl border border-line bg-surface p-4"
    >
      <p className="text-sm font-medium text-foreground">MetaMask &amp; EVM browser wallet sign-in</p>
      {phase === "pending" ? (
        <p
          role="status"
          aria-live="polite"
          data-testid="browser-wallet-pending"
          className="mt-2 text-xs text-neutral-300"
        >
          Waiting for your wallet: approve the sign-in request…
        </p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1">
          {choices.map((choice) => (
            <li key={choice.key}>
              <button
                type="button"
                data-testid={`browser-wallet-provider-${choice.key.replace(/[^a-zA-Z0-9-]/g, "-")}`}
                onClick={() => void run(choice.chosen)}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-neutral-700 bg-neutral-800 px-4 py-2 text-sm font-medium text-neutral-100 hover:bg-neutral-900 disabled:opacity-60"
              >
                Sign in with {choice.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {phase === "error" && (
        <p
          role="alert"
          data-testid="browser-wallet-error"
          className="mt-2 text-xs text-amber-300"
        >
          {error ?? "Sign-in did not complete. Tap above to try again."}
        </p>
      )}
      {phase === "success" && (
        <p role="status" className="mt-2 text-xs text-emerald-300">
          Signed in. Redirecting…
        </p>
      )}
    </section>
  );
}

export default BrowserWalletSignIn;
