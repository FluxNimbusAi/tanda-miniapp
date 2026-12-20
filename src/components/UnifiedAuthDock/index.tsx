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

    // Progressive fallback for browsers without <dialog closedby="any">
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

  const qrPayload =
    url.length <= 106
      ? url
      : (buildWorldAppLaunch("/")?.universal ?? url.slice(0, 106));
  const qr = qrSvg(qrPayload, { modulePx: 4 });

  return (
    <dialog
      ref={dlgRef}
      data-qr-launch-dialog=""
      data-testid="phone-launch-qr-dialog"
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, unknown>)}
    >
      <div className="space-y-3 text-left">
        <div className="space-y-1">
          <h1 id={titleId} className="text-base font-bold text-[#F1F5F9]">
            {title}
          </h1>
          <p className="text-xs leading-relaxed text-[#94A3B8]">
            World App runs on iOS &amp; Android. Scan to open on your phone without desktop regional blocks, or click Web to connect MetaMask here.
          </p>
        </div>

        <div className="flex justify-center py-1">
          <div className="rounded-xl bg-[#F1F5F9] p-3">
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

        <p className="break-all rounded-lg bg-[#070A10] px-2.5 py-2 font-mono text-[10px] text-[#94A3B8]">
          {url}
        </p>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            data-testid="phone-qr-copy"
            onClick={() => {
              void navigator.clipboard?.writeText(url).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }).catch(() => {});
            }}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border-0 bg-[#171E2C] px-3.5 text-xs font-semibold text-[#38BDF8] hover:bg-[#242E42] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            {copied ? "Copied link" : "Copy link"}
          </button>
          <form method="dialog">
            <button
              type="submit"
              autoFocus
              data-testid="phone-qr-close"
              onClick={() => onClose()}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border-0 bg-[#171E2C] px-4 text-xs font-semibold text-[#F1F5F9] hover:bg-[#242E42] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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
  const dlgRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [webBusy, setWebBusy] = useState(false);
  const [webNotice, setWebNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const mobileClient = typeof window !== "undefined" && !isDesktopBrowser();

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

    // Progressive fallback for browsers without <dialog closedby="any"> (e.g. Safari)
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

  const launchUrl =
    buildWorldAppLaunch(redirectPath)?.universal ??
    "https://world.org/mini-app?app_id=app_e691f66620f3537878f639160a0e31f7&path=%2F";
  const qrPayload =
    launchUrl.length <= 106
      ? launchUrl
      : (buildWorldAppLaunch("/")?.universal ?? launchUrl.slice(0, 106));
  const qr = qrSvg(qrPayload, { modulePx: 4 });

  const handleBrowserWallet = async () => {
    setWebNotice(null);
    if (probeCapability() === "eip1193") {
      setWebBusy(true);
      try {
        await browserWalletAuth({ redirectTo: redirectPath });
        onClose();
      } catch {
        setWebNotice("Approve your MetaMask or EVM wallet signature request to finish signing in.");
      } finally {
        setWebBusy(false);
      }
      return;
    }
    setWebNotice(
      "No EVM browser wallet detected here. Open in a MetaMask-enabled browser or scan the World App QR below.",
    );
  };

  return (
    <dialog
      ref={dlgRef}
      data-qr-launch-dialog=""
      data-testid="in-app-auth-dialog"
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, unknown>)}
    >
      <div className="space-y-3 text-left">
        <div className="space-y-1">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#38BDF8]">
            In-App Sign In
          </p>
          <h1 id={titleId} className="text-base font-bold text-[#F1F5F9]">
            {title}
          </h1>
          <p className="text-xs leading-relaxed text-[#94A3B8]">
            Connect an EVM browser wallet right here, or scan the QR code with World App on iOS or Android. Zero external browser redirects.
          </p>
        </div>

        <button
          type="button"
          data-testid="in-app-auth-web-btn"
          disabled={webBusy}
          onClick={() => void handleBrowserWallet()}
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border-0 bg-[#171E2C] px-4 text-xs font-bold text-[#38BDF8] transition hover:bg-[#242E42] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
        >
          {webBusy ? "Connecting Web Wallet…" : "Connect Browser Wallet (MetaMask / EVM)"}
        </button>

        {webNotice && (
          <p
            role="status"
            data-testid="in-app-auth-web-notice"
            className="obsidian-tonal-well rounded-lg px-3 py-2 text-[11px] text-[#F7931A]"
          >
            {webNotice}
          </p>
        )}

        <div className="flex flex-col items-center gap-2 border-t border-white/[0.06] pt-3">
          <span className="text-[11px] font-semibold text-[#F1F5F9]">
            Or scan with World App on your phone
          </span>
          <div className="rounded-xl bg-[#F1F5F9] p-2.5">
            <svg
              viewBox={`0 0 ${qr.size} ${qr.size}`}
              width={152}
              height={152}
              role="img"
              aria-label="World App sign-in QR code"
              data-testid="in-app-auth-qr-svg"
            >
              <path d={qr.d} fill="#070A10" />
            </svg>
          </div>
          {mobileClient && (
            <a
              href={launchUrl}
              data-testid="in-app-auth-mobile-wa"
              className="v3-well-btn inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-3.5 text-xs font-semibold text-[#F1F5F9]"
            >
              Open World App on this phone
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            data-testid="in-app-auth-copy-btn"
            onClick={() => {
              void navigator.clipboard
                ?.writeText(launchUrl)
                .then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                })
                .catch(() => {});
            }}
            className="v3-well-btn inline-flex min-h-[44px] items-center justify-center rounded-xl px-3.5 text-xs font-semibold text-[#38BDF8]"
          >
            {copied ? "Copied link" : "Copy link"}
          </button>
          <form method="dialog">
            <button
              type="submit"
              autoFocus
              data-testid="in-app-auth-close"
              onClick={() => onClose()}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border-0 bg-[#171E2C] px-4 text-xs font-semibold text-[#F1F5F9] hover:bg-[#242E42] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            >
              Close
            </button>
          </form>
        </div>
      </div>
    </dialog>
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
    "https://world.org/mini-app?app_id=app_e691f66620f3537878f639160a0e31f7&path=%2F";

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
        setWebNotice("Approve MetaMask or EVM wallet prompt, or visit /profile to retry.");
      } finally {
        setWebBusy(false);
      }
      return;
    }
    setWebNotice("No EVM browser wallet detected here. Open with MetaMask or scan App QR.");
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
          className="inline-flex h-[32px] min-h-[32px] shrink-0 items-center justify-center gap-1 whitespace-nowrap border-0 bg-transparent px-2 text-[10px] font-semibold text-[#F1F5F9] transition hover:bg-[#242E42] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8] min-[420px]:px-2.5"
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
            className="inline-flex h-[32px] min-h-[32px] shrink-0 items-center justify-center gap-1 whitespace-nowrap border-0 bg-transparent px-2 text-[10px] font-semibold text-[#F1F5F9] transition hover:bg-[#242E42] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8] min-[420px]:px-2.5"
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
            className="inline-flex h-[32px] min-h-[32px] shrink-0 items-center justify-center gap-1 whitespace-nowrap border-0 bg-transparent px-2 text-[10px] font-semibold text-[#F1F5F9] transition hover:bg-[#242E42] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8] min-[420px]:px-2.5"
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
            className={`inline-flex h-[32px] min-h-[32px] shrink-0 items-center justify-center gap-1 whitespace-nowrap border-0 bg-transparent px-2 text-[10px] font-semibold transition hover:bg-[#242E42] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8] min-[420px]:px-2.5 ${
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

export default UnifiedAuthDock;
