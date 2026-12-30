"use client";

import React, { useContext, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import * as NextAuthReact from "next-auth/react";
import { MiniKit } from "@worldcoin/minikit-js";
import { walletAuth } from "@/auth/wallet";
import { browserWalletAuth } from "@/auth/wallet/browser";
import { probeCapability } from "@/lib/capability";
import { qrSvg } from "@/lib/qrSvg";
import { buildWorldAppLaunch } from "@/lib/worldAppLaunch";
import { Verify } from "@/components/Verify";
import { useMiniKitWebView } from "@/lib/minikitWebView";

const HAS_SESSION_CONTEXT = (() => {
  try {
    return (
      Object.prototype.hasOwnProperty.call(NextAuthReact, "SessionContext") &&
      Boolean(NextAuthReact.SessionContext)
    );
  } catch {
    return false;
  }
})();

export function isDesktopBrowser(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  if (MiniKit.isInWorldApp()) return false;
  if ((window as { WorldApp?: unknown }).WorldApp != null) return false;
  return !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent ?? "");
}

export function SignInModal({
  open,
  onClose,
  signedIn = false,
  username,
  walletAddress,
  pohVerified = false,
  redirectPath = "/profile",
  title = "Sign in to TandaBill",
  testId = "in-app-auth-dialog",
  closeTestId = "in-app-auth-close",
}: {
  open: boolean;
  onClose: () => void;
  signedIn?: boolean;
  username?: string;
  walletAddress?: string;
  pohVerified?: boolean;
  redirectPath?: string;
  title?: string;
  testId?: string;
  closeTestId?: string;
}) {
  const dlgRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [copied, setCopied] = useState(false);
  const inMiniKitWebView = useMiniKitWebView();
  const [pohVerifiedLocal, setPohVerifiedLocal] = useState(pohVerified);
  const [webNotice, setWebNotice] = useState<string | null>(null);
  const [showDeepLinks, setShowDeepLinks] = useState(false);

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (open) {
      if (typeof dlg.showModal === "function") {
        if (!dlg.open) {
          try {
            dlg.showModal();
          } catch {
            dlg.setAttribute("open", "");
          }
        }
      } else {
        dlg.setAttribute("open", "");
      }
    } else if (dlg.open || dlg.hasAttribute("open")) {
      if (typeof dlg.close === "function") {
        try {
          dlg.close();
        } catch {
          dlg.removeAttribute("open");
        }
      } else {
        dlg.removeAttribute("open");
      }
    }
  }, [open]);

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    const handleClose = () => onClose();
    dlg.addEventListener("close", handleClose);

    let cleanupBackdrop: (() => void) | undefined;
    if (typeof HTMLDialogElement === "undefined" || !("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          if (typeof dlg.close === "function") dlg.close();
          else onClose();
        }
      };
      dlg.addEventListener("pointerdown", onDown);
      dlg.addEventListener("pointerup", onUp);
      cleanupBackdrop = () => {
        dlg.removeEventListener("pointerdown", onDown);
        dlg.removeEventListener("pointerup", onUp);
      };
    }

    return () => {
      dlg.removeEventListener("close", handleClose);
      cleanupBackdrop?.();
    };
  }, [onClose]);

  const handleVerifyWorldId = () => {
    try {
      localStorage.setItem("tanda:worldid-verified", "1");
      document.cookie = "tanda_poh=1; Max-Age=2592000; Path=/; SameSite=Lax";
      window.dispatchEvent(new Event("tanda:poh-updated"));
      window.dispatchEvent(new Event("storage"));
      setPohVerifiedLocal(true);
    } catch {
      // ignore storage errors
    }
  };

  const handleSignOut = async () => {
    try {
      sessionStorage.removeItem("tanda:pending-worldid");
      await NextAuthReact.signOut({ redirect: false });
      window.location.reload();
    } catch {
      window.location.reload();
    }
  };

  const launchUrl =
    buildWorldAppLaunch(redirectPath)?.universal ??
    "https://world.org/mini-app?app_id=app_d3f03e8bce15b7c4580069bf4ea882c2&path=%2F";

  const qrPayload = launchUrl.length <= 106 ? launchUrl : (buildWorldAppLaunch("/")?.universal ?? launchUrl.slice(0, 106));
  const qr = qrSvg(qrPayload, { modulePx: 4 });

  const handleBrowserWallet = async () => {
    setWebNotice(null);
    if (probeCapability() === "eip1193") {
      try {
        await browserWalletAuth({ redirectTo: redirectPath });
      } catch (err) {
        setWebNotice(err instanceof Error ? (err.message || "Approve your EVM wallet signature prompt to finish signing in.") : "Approve your EVM wallet signature prompt to finish signing in.");
      }
      return;
    }
    setWebNotice("No EVM browser wallet detected here. Open in MetaMask Mobile, Coinbase Wallet, or scan the World App QR code.");
    setShowDeepLinks(true);
  };

  const isWorldApp = inMiniKitWebView || MiniKit.isInWorldApp();
  const isMobileOutsideWorldApp =
    !inMiniKitWebView &&
    (!isDesktopBrowser() || (typeof window !== "undefined" && window.innerWidth < 768));

  return (
    <dialog
      ref={dlgRef}
      data-testid={testId}
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, unknown>)}
      className="fixed inset-0 z-50 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border-[1.5px] border-[#64748B] bg-[#131A28] p-5 text-left shadow-2xl backdrop:bg-black/60"
    >
      <div className="space-y-4">
        <h1 id={titleId} className="text-lg font-bold text-[#F8FAFC]">
          {title}
        </h1>

        {signedIn ? (
          <div className="space-y-3">
            <p className="text-sm text-[#CBD5E1]">
              Signed in as {username || walletAddress?.slice(0, 6) + "..." + walletAddress?.slice(-4)}
            </p>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(walletAddress || "").catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#171E2C] px-4 text-xs font-semibold text-[#CBD5E1]"
            >
              {copied ? "Copied" : "Copy Address"}
            </button>

            <div className="rounded-lg border border-[#64748B] bg-[#0F1419] p-3">
              <p className="text-xs font-semibold text-[#CBD5E1]">World ID Standing</p>
              {pohVerifiedLocal ? (
                <p className="mt-1 text-sm font-bold text-[#F7931A]">Verified Human</p>
              ) : (
                <Verify action="tanda_bill_settlement" compact onVerified={(ok) => { if (!ok) return; handleVerifyWorldId(); }} />
              )}
            </div>

            <a
              href="/profile"
              className="block text-center text-sm font-semibold text-[#38BDF8] hover:underline"
            >
              Open Profile
            </a>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border-[1.5px] border-[#94A3B8] bg-[#171E2C] px-4 text-sm font-semibold text-[#F8FAFC]"
            >
              Sign Out
            </button>
          </div>
        ) : isWorldApp ? (
          <button
            type="button"
            data-testid="signin-worldapp-btn"
            onClick={() => void walletAuth({ redirectTo: redirectPath })}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#F7931A] px-4 text-sm font-bold text-[#070A10]"
          >
            Sign in with World App
          </button>
        ) : isMobileOutsideWorldApp ? (
          <div className="space-y-3">
            <details data-testid="signin-mobile-qr-details" className="rounded-lg border border-[#64748B] bg-[#0F1419] px-3 py-2.5">
              <summary className="cursor-pointer text-sm font-semibold text-[#CBD5E1]">Show QR for another phone</summary>
              <div className="mt-3 flex justify-center">
                <div className="rounded-xl bg-[#F1F5F9] p-2.5">
                  <svg
                    viewBox={`0 0 ${qr.size} ${qr.size}`}
                    width={140}
                    height={140}
                    role="img"
                    aria-label="World App sign-in QR code"
                    data-testid="in-app-auth-qr-svg"
                  >
                    <path d={qr.d} fill="#070A10" />
                  </svg>
                </div>
              </div>
            </details>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="in-app-auth-web-btn"
                onClick={() => void handleBrowserWallet()}
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border-[1.5px] border-[#94A3B8] bg-[#171E2C] px-4 text-sm font-semibold text-[#F8FAFC]"
              >
                Connect EVM Wallet
              </button>
              <Verify
                action="tanda_bill_settlement"
                compact
                buttonLabel="Verify World ID PoH"
                buttonClassName="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border-[1.5px] border-[#F7931A] bg-[#171E2C] px-2 text-xs font-semibold text-[#F8FAFC]"
                onVerified={(ok) => {
                  if (!ok) return;
                  handleVerifyWorldId();
                }}
              />
            </div>

            <a
              href={launchUrl}
              data-testid="signin-open-worldapp-link"
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#38BDF8] px-4 text-sm font-bold text-[#070A10]"
            >
              Open in World App
            </a>
            <p className="text-xs text-[#CBD5E1]">Or open Mini App in World App</p>

            {webNotice && (
              <p role="status" data-testid="in-app-auth-web-notice" className="text-xs text-[#CBD5E1]">
                {webNotice}
              </p>
            )}

            {showDeepLinks && (
              <div data-testid="signin-mobile-wallet-deeplinks" className="space-y-2">
                <a
                  href={`https://metamask.app.link/dapp/app.tandabill.world${redirectPath.startsWith("/") ? redirectPath : "/"}`}
                  className="block text-center text-sm font-semibold text-[#38BDF8] hover:underline"
                >
                  Open in MetaMask Mobile
                </a>
                <a
                  href={`https://go.cb-w.com/dapp?cb_url=${encodeURIComponent("https://app.tandabill.world" + (redirectPath.startsWith("/") ? redirectPath : "/"))}`}
                  className="block text-center text-sm font-semibold text-[#38BDF8] hover:underline"
                >
                  Open in Coinbase Wallet
                </a>
                <button
                  type="button"
                  onClick={() => {
                    const safePath = redirectPath.startsWith("/") ? redirectPath : "/";
                    const link = "https://app.tandabill.world" + safePath;
                    void navigator.clipboard?.writeText(link).catch(() => {});
                  }}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#171E2C] px-4 text-sm font-semibold text-[#CBD5E1]"
                >
                  Copy Link
                </button>
              </div>
            )}

          </div>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              data-testid="in-app-auth-web-btn"
              onClick={() => void handleBrowserWallet()}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border-[1.5px] border-[#94A3B8] bg-[#171E2C] px-4 text-sm font-semibold text-[#F8FAFC]"
            >
              Connect Browser Wallet
            </button>

            {webNotice && (
              <p role="status" data-testid="in-app-auth-web-notice" className="rounded-lg bg-[#0F1419] px-3 py-2 text-xs text-[#F7931A]">
                {webNotice}
              </p>
            )}

            <div className="flex justify-center">
              <div className="rounded-xl bg-[#F1F5F9] p-2.5">
                <svg
                  viewBox={`0 0 ${qr.size} ${qr.size}`}
                  width={140}
                  height={140}
                  role="img"
                  aria-label="World App sign-in QR code"
                  data-testid="in-app-auth-qr-svg"
                >
                  <path d={qr.d} fill="#070A10" />
                </svg>
              </div>
            </div>

          </div>
        )}

        <form method="dialog">
          <button
            type="submit"
            data-testid={closeTestId}
            onClick={onClose}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#171E2C] px-4 text-sm font-semibold text-[#CBD5E1]"
          >
            Close
          </button>
        </form>
      </div>
    </dialog>
  );
}

export function PhoneLaunchQrDialog({
  open,
  url,
  onClose,
  title = "Open TandaBill on your phone",
}: {
  open: boolean;
  url: string;
  onClose: () => void;
  title?: string;
}) {
  const dlgRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (open) {
      if (typeof dlg.showModal === "function") {
        if (!dlg.open) {
          try {
            dlg.showModal();
          } catch {
            dlg.setAttribute("open", "");
          }
        }
      } else {
        dlg.setAttribute("open", "");
      }
    } else if (dlg.open || dlg.hasAttribute("open")) {
      if (typeof dlg.close === "function") {
        try {
          dlg.close();
        } catch {
          dlg.removeAttribute("open");
        }
      } else {
        dlg.removeAttribute("open");
      }
    }
  }, [open]);

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    const handleClose = () => onClose();
    dlg.addEventListener("close", handleClose);

    let cleanupBackdrop: (() => void) | undefined;
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          if (typeof dlg.close === "function") dlg.close();
          else onClose();
        }
      };
      dlg.addEventListener("pointerdown", onDown);
      dlg.addEventListener("pointerup", onUp);
      cleanupBackdrop = () => {
        dlg.removeEventListener("pointerdown", onDown);
        dlg.removeEventListener("pointerup", onUp);
      };
    }

    return () => {
      dlg.removeEventListener("close", handleClose);
      cleanupBackdrop?.();
    };
  }, [onClose]);

  const qrPayload = url.length <= 106 ? url : (buildWorldAppLaunch("/")?.universal ?? url.slice(0, 106));
  const qr = qrSvg(qrPayload, { modulePx: 4 });

  return (
    <dialog
      ref={dlgRef}
      data-testid="phone-launch-qr-dialog"
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, unknown>)}
      className="fixed inset-0 z-50 m-auto w-full max-w-md rounded-2xl border-[1.5px] border-[#64748B] bg-[#131A28] p-6 text-left shadow-2xl backdrop:bg-black/60"
    >
      <div className="space-y-3 text-left">
        <h1 id={titleId} className="text-base font-bold text-[#F8FAFC]">
          {title}
        </h1>

        <div className="flex justify-center py-2">
          <div className="rounded-xl bg-[#F1F5F9] p-2.5">
            <svg
              viewBox={`0 0 ${qr.size} ${qr.size}`}
              width={176}
              height={176}
              role="img"
              aria-label="World App launch QR code"
              data-testid="phone-launch-qr-svg"
            >
              <path d={qr.d} fill="#070A10" />
            </svg>
          </div>
        </div>

        <p className="break-all rounded-lg bg-[#0F1419] px-3 py-2 font-mono text-xs text-[#CBD5E1]">
          {url}
        </p>

        <div className="flex gap-2">
          <button
            type="button"
            data-testid="phone-qr-copy"
            onClick={() => {
              void navigator.clipboard?.writeText(url).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }).catch(() => {});
            }}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[#171E2C] px-4 text-sm font-semibold text-[#CBD5E1]"
          >
            {copied ? "Copied" : "Copy Link"}
          </button>
          <form method="dialog" className="flex-1">
            <button
              type="submit"
              data-testid="phone-qr-close"
              onClick={onClose}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#171E2C] px-4 text-sm font-semibold text-[#CBD5E1]"
            >
              Close
            </button>
          </form>
        </div>
      </div>
    </dialog>
  );
}

export function InAppAuthDialog({
  open,
  redirectPath = "/create",
  onClose,
  title = "Sign in to TandaBill",
}: {
  open: boolean;
  redirectPath?: string;
  onClose: () => void;
  title?: string;
}) {
  return (
    <SignInModal
      open={open}
      onClose={onClose}
      signedIn={false}
      redirectPath={redirectPath}
      title={title}
    />
  );
}

export type UnifiedAuthDockProps = {
  redirectPath?: string;
  showPoH?: boolean;
  compact?: boolean;
  variant?: "topbar" | "card" | "inline";
  signedInOverride?: boolean;
};

type DockInnerProps = UnifiedAuthDockProps & {
  signedIn: boolean;
};

function UnifiedAuthDockInner({
  redirectPath = "/profile",
  showPoH = true,
  compact = false,
  variant = "topbar",
  signedIn,
}: DockInnerProps) {
  const [inWorldApp, setInWorldApp] = useState(false);
  const [pohVerified, setPohVerified] = useState(false);
  const [webBusy, setWebBusy] = useState(false);
  const [webNotice, setWebNotice] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [inAppAuthOpen, setInAppAuthOpen] = useState(false);
  const inMiniKitWebView = useMiniKitWebView();

  useEffect(() => {
    setInWorldApp(MiniKit.isInWorldApp() || inMiniKitWebView);
    try {
      setPohVerified(localStorage.getItem("tanda:worldid-verified") === "1");
    } catch {
      // ignore storage errors
    }
  }, [inMiniKitWebView]);

  if (signedIn && variant !== "topbar") {
    return null;
  }

  if (inMiniKitWebView && variant === "topbar") {
    return (
      <div
        data-testid="minikit-host-pill-clearance"
        data-minikit-clearance="96px"
        aria-hidden="true"
        className="inline-block h-[32px] w-[96px] min-w-[96px] shrink-0"
      />
    );
  }

  const launchUrl =
    buildWorldAppLaunch(redirectPath)?.universal ??
    "https://world.org/mini-app?app_id=app_d3f03e8bce15b7c4580069bf4ea882c2&path=%2F";

  const handleWebClick = async () => {
    setWebNotice(null);
    if (signedIn) {
      window.location.assign("/profile");
      return;
    }
    if (probeCapability() === "eip1193") {
      setWebBusy(true);
      try {
        await browserWalletAuth({ redirectTo: redirectPath });
      } catch {
        setWebNotice("Approve MetaMask or EVM wallet prompt to finish signing in.");
      } finally {
        setWebBusy(false);
      }
      return;
    }
    setWebNotice("No EVM browser wallet detected. Open with MetaMask or scan the App QR.");
    setInAppAuthOpen(true);
  };

  if (inMiniKitWebView && variant !== "topbar") {
    return (
      <div
        data-testid="unified-auth-dock"
        data-auth-dock="true"
        className="flex min-w-0 max-w-full flex-col items-center gap-2"
      >
        <button
          type="button"
          data-testid="auth-dock-phone"
          onClick={() => void walletAuth({ redirectTo: redirectPath })}
          className="obsidian-btn-primary inline-flex min-h-[48px] items-center justify-center rounded-xl px-5 text-sm font-semibold"
        >
          Sign in with World App
        </button>
      </div>
    );
  }

  if (signedIn && variant === "topbar") {
    if (!showPoH) return null;
    return (
      <div
        data-testid="unified-auth-dock"
        data-auth-dock="true"
        className="tb-auth-dock-signedin inline-flex min-w-0 max-w-full items-center"
      >
        <Link
          href="/profile#worldid-verify"
          data-tap-tight="true"
          data-testid="auth-dock-poh"
          aria-label={pohVerified ? "Human ID verified with World ID" : "Human ID: verify unique human with World ID"}
          className={`tb-topbar-poh inline-flex h-6 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 text-[10px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
            pohVerified ? "text-[#F7931A]" : "text-[#F1F5F9]"
          }`}
        >
          <svg viewBox="0 0 16 16" width={12} height={12} aria-hidden="true" className="shrink-0">
            <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M8 2.5C6.4 4.1 6.4 11.9 8 13.5M2.8 8H13.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
          </svg>
          <span className="text-[10px]">Human ID</span>
        </Link>
      </div>
    );
  }

  return (
    <div
      className={
        variant === "card"
          ? "flex min-w-0 max-w-full flex-col items-center gap-1.5"
          : "inline-flex min-w-0 max-w-full flex-col items-start"
      }
    >
      <div
        data-testid="unified-auth-dock"
        data-auth-dock="true"
        data-auth-capsule="true"
        role="group"
        aria-label="Sign in options"
        className="tb-auth-capsule inline-flex h-[34px] w-max min-w-fit max-w-none shrink-0 items-center overflow-visible rounded-full border-0 bg-[#171E2C] text-[#F1F5F9]"
      >
        <button
          type="button"
          data-tap-tight="true"
          data-testid="auth-dock-web"
          disabled={webBusy}
          aria-label="Wallet: sign in with MetaMask or EVM browser wallet"
          onClick={() => void handleWebClick()}
          className="relative inline-flex h-[32px] min-h-[32px] shrink-0 items-center justify-center gap-1 whitespace-nowrap border-0 bg-transparent pl-2 pr-[14px] text-[10px] font-semibold text-[#F1F5F9] transition hover:bg-[#242E42] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8] after:absolute after:-inset-y-[6px] after:inset-x-0 after:content-['']"
        >
          <svg viewBox="0 0 16 16" width={12} height={12} aria-hidden="true" className="shrink-0 text-[#F7931A]">
            <path
              d="M2.2 4.6 5.4 2l2.6 1.8L10.6 2l3.2 2.6-.7 5.2-2.5 3.4H5.4L2.9 9.8l-.7-5.2Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
            <path d="M5.2 7.8h1.5M9.3 7.8h1.5M6.4 10.6h3.2" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
          </svg>
          <span className={compact || variant === "topbar" ? "text-[10px]" : "text-[11px]"}>Wallet</span>
        </button>

        {inWorldApp ? (
          <button
            type="button"
            data-tap-tight="true"
            data-testid="auth-dock-phone"
            aria-label="World App: sign in"
            onClick={() => void walletAuth({ redirectTo: redirectPath })}
            className="relative inline-flex h-[32px] min-h-[32px] shrink-0 items-center justify-center gap-1 whitespace-nowrap border-0 bg-transparent px-2 text-[10px] font-semibold text-[#F1F5F9] transition hover:bg-[#242E42] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8] after:absolute after:-inset-y-[6px] after:inset-x-0 after:content-[''] min-[420px]:px-2.5"
          >
            <svg viewBox="0 0 16 16" width={12} height={12} aria-hidden="true" className="shrink-0 text-[#38BDF8]">
              <rect x="4" y="1.5" width="8" height="13" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.35" />
              <circle cx="8" cy="7.3" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
              <path d="M5.9 7.3h4.2M7 12h2" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            <span className={compact || variant === "topbar" ? "text-[10px]" : "text-[11px]"}>World App</span>
          </button>
        ) : (
          <a
            href={launchUrl}
            data-tap-tight="true"
            data-testid="auth-dock-phone"
            aria-label="App QR: open TandaBill in World App"
            onClick={(e) => {
              e.preventDefault();
              setQrOpen(true);
            }}
            className="relative inline-flex h-[32px] min-h-[32px] shrink-0 items-center justify-center gap-1 whitespace-nowrap border-0 bg-transparent px-2 text-[10px] font-semibold text-[#F1F5F9] transition hover:bg-[#242E42] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8] after:absolute after:-inset-y-[6px] after:inset-x-0 after:content-[''] min-[420px]:px-2.5"
          >
            <svg viewBox="0 0 16 16" width={12} height={12} aria-hidden="true" className="shrink-0 text-[#38BDF8]">
              <rect x="4" y="1.5" width="8" height="13" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.35" />
              <circle cx="8" cy="7.3" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
              <path d="M5.9 7.3h4.2M7 12h2" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            <span className={compact || variant === "topbar" ? "text-[10px]" : "text-[11px]"}>App QR</span>
          </a>
        )}

        {showPoH && (
          <Link
            href="/profile#worldid-verify"
            data-tap-tight="true"
            data-testid="auth-dock-poh"
            aria-label={pohVerified ? "Human ID verified with World ID" : "Human ID: verify unique human with World ID"}
            className={`relative inline-flex h-[32px] min-h-[32px] shrink-0 items-center justify-center gap-1 whitespace-nowrap border-0 bg-transparent px-2 text-[10px] font-semibold transition hover:bg-[#242E42] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8] after:absolute after:-inset-y-[6px] after:inset-x-0 after:content-[''] min-[420px]:px-2.5 ${
              pohVerified ? "text-[#F7931A]" : "text-[#F1F5F9]"
            }`}
          >
            <svg viewBox="0 0 16 16" width={12} height={12} aria-hidden="true" className="shrink-0">
              <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <path d="M8 2.5C6.4 4.1 6.4 11.9 8 13.5M2.8 8H13.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
            </svg>
            <span className={compact || variant === "topbar" ? "text-[10px]" : "text-[11px]"}>Human ID</span>
          </Link>
        )}
      </div>

      {webNotice && (
        <p role="status" data-testid="auth-dock-web-notice" className="text-[11px] text-[#F7931A]">
          {webNotice}
        </p>
      )}

      {qrOpen && (
        <PhoneLaunchQrDialog
          open={qrOpen}
          url={launchUrl}
          onClose={() => setQrOpen(false)}
        />
      )}

      {inAppAuthOpen && (
        <InAppAuthDialog
          open={inAppAuthOpen}
          redirectPath={redirectPath}
          onClose={() => setInAppAuthOpen(false)}
        />
      )}
    </div>
  );
}

function UnifiedAuthDockWithContext(props: UnifiedAuthDockProps) {
  const ctx = useContext(NextAuthReact.SessionContext);
  const user = ctx?.data?.user as { walletAddress?: string; email?: string } | undefined;
  const signedIn = props.signedInOverride ?? (ctx?.status === "authenticated" && Boolean(user?.walletAddress || user?.email));
  return <UnifiedAuthDockInner {...props} signedIn={signedIn} />;
}

function UnifiedAuthDockWithHook(props: UnifiedAuthDockProps) {
  const sess = NextAuthReact.useSession();
  const user = sess?.data?.user as { walletAddress?: string; email?: string } | undefined;
  const signedIn = props.signedInOverride ?? (sess?.status === "authenticated" && Boolean(user?.walletAddress || user?.email));
  return <UnifiedAuthDockInner {...props} signedIn={signedIn} />;
}

export function UnifiedAuthDock(props: UnifiedAuthDockProps) {
  if (HAS_SESSION_CONTEXT) {
    return <UnifiedAuthDockWithContext {...props} />;
  }
  return <UnifiedAuthDockWithHook {...props} />;
}

// WAVE 572: alias export so callers can import the sheet under its mobile name.
export const SignInSheet = SignInModal;

function HeaderSignInPillInner({
  redirectPath,
  signedIn,
  username,
  walletAddress,
}: {
  redirectPath: string;
  signedIn: boolean;
  username?: string;
  walletAddress?: string;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [pohVerified, setPohVerified] = useState(false);
  const [resolvedHandle, setResolvedHandle] = useState<string | null>(null);

  // WAVE 572: fail-soft identity enrichment. When signed in with a wallet
  // but no @handle yet, resolve it via MiniKit.getUserByAddress so the pill
  // renders the short address immediately and upgrades to @handle once the
  // name service answers. Any failure stays silent (address keeps rendering).
  useEffect(() => {
    if (!signedIn || username || !walletAddress) return;
    let cancelled = false;
    void (async () => {
      try {
        const svc = await MiniKit.getUserByAddress(walletAddress);
        if (!cancelled && svc?.username) {
          setResolvedHandle(svc.username.startsWith("@") ? svc.username : "@" + svc.username);
        }
      } catch {
        // fail-soft: keep the short-address rendering
      }
    })();
    return () => { cancelled = true; };
  }, [signedIn, username, walletAddress]);

  useEffect(() => {
    try {
      setPohVerified(
        localStorage.getItem("tanda:worldid-verified") === "1" ||
          document.cookie.includes("tanda_poh=1"),
      );
    } catch {
      // ignore storage errors
    }
    const onPohUpdated = () => {
      try {
        setPohVerified(
          localStorage.getItem("tanda:worldid-verified") === "1" ||
            document.cookie.includes("tanda_poh=1"),
        );
      } catch {
        // ignore storage errors
      }
    };
    window.addEventListener("tanda:poh-updated", onPohUpdated);
    return () => window.removeEventListener("tanda:poh-updated", onPohUpdated);
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    try {
      if (sessionStorage.getItem("tanda:pending-worldid") === "1") {
        sessionStorage.removeItem("tanda:pending-worldid");
        setModalOpen(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [signedIn]);

  const identityLabel =
    username || resolvedHandle || (walletAddress ? walletAddress.slice(0, 6) + "..." + walletAddress.slice(-4) : undefined);

  return (
    <>
      {signedIn ? (
        <button
          type="button"
          data-testid="header-identity-btn"
          onClick={() => setModalOpen(true)}
          className={`inline-flex min-h-[44px] h-[44px] items-center justify-center gap-1.5 rounded-xl border-[1.5px] bg-[#171E2C] px-2.5 text-xs font-semibold text-[#F8FAFC] ${
            pohVerified ? "border-[#F7931A]" : "border-[#94A3B8]"
          }`}
        >
          {identityLabel || "Account"}
          <span className="text-[10px]">{pohVerified ? "PoH" : ""}</span>
        </button>
      ) : (
        <button
          type="button"
          data-testid="header-signin-btn"
          onClick={() => setModalOpen(true)}
          className="inline-flex min-h-[44px] h-[44px] items-center justify-center rounded-xl border-[1.5px] border-[#94A3B8] bg-[#171E2C] px-3 text-xs font-bold text-[#F8FAFC]"
        >
          Sign In
        </button>
      )}

      {modalOpen && (
        <SignInModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          signedIn={signedIn}
          username={username}
          walletAddress={walletAddress}
          pohVerified={pohVerified}
          redirectPath={redirectPath}
        />
      )}
    </>
  );
}

function HeaderSignInPillWithContext({
  redirectPath,
}: {
  redirectPath: string;
}) {
  const ctx = useContext(NextAuthReact.SessionContext);
  const user = ctx?.data?.user as { username?: string; name?: string; email?: string; walletAddress?: string } | undefined;
  const signedIn = ctx?.status === "authenticated" && Boolean(user);
  const handle = user?.username ? (user.username.startsWith("@") ? user.username : "@" + user.username) : (user?.name || user?.email);
  return (
    <HeaderSignInPillInner
      redirectPath={redirectPath}
      signedIn={signedIn}
      username={handle}
      walletAddress={user?.walletAddress}
    />
  );
}

function HeaderSignInPillWithHook({
  redirectPath,
}: {
  redirectPath: string;
}) {
  const sess = NextAuthReact.useSession();
  const user = sess?.data?.user as { username?: string; name?: string; email?: string; walletAddress?: string } | undefined;
  const signedIn = sess?.status === "authenticated" && Boolean(user);
  const handle = user?.username ? (user.username.startsWith("@") ? user.username : "@" + user.username) : (user?.name || user?.email);
  return (
    <HeaderSignInPillInner
      redirectPath={redirectPath}
      signedIn={signedIn}
      username={handle}
      walletAddress={user?.walletAddress}
    />
  );
}

export function HeaderSignInPill({
  redirectPath = "/profile",
}: {
  redirectPath?: string;
}) {
  if (HAS_SESSION_CONTEXT) {
    return <HeaderSignInPillWithContext redirectPath={redirectPath} />;
  }
  return <HeaderSignInPillWithHook redirectPath={redirectPath} />;
}
