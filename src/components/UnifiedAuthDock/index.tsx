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
          <h1 id={titleId} className="text-base font-bold text-[#F8FAFC]">
            {title}
          </h1>
          <p className="text-xs leading-relaxed text-slate-300">
            World App runs on iOS &amp; Android. Scan to open on your phone without desktop regional blocks, or click Web to connect MetaMask here.
          </p>
        </div>

        <div className="flex justify-center py-1">
          <div className="rounded-xl bg-[#F8FAFC] p-3">
            <svg
              viewBox={`0 0 ${qr.size} ${qr.size}`}
              width={176}
              height={176}
              role="img"
              aria-label="World App launch QR code"
              data-testid="phone-launch-qr-svg"
            >
              <path d={qr.d} fill="#06090F" />
            </svg>
          </div>
        </div>

        <p className="break-all rounded-lg border border-slate-800 bg-[#06090F] px-2.5 py-2 font-mono text-[10px] text-slate-400">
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
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-sky-500/45 bg-sky-500/12 px-3.5 text-xs font-semibold text-sky-300 hover:border-sky-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            {copied ? "Copied link" : "Copy link"}
          </button>
          <form method="dialog">
            <button
              type="submit"
              autoFocus
              data-testid="phone-qr-close"
              onClick={() => onClose()}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-4 text-xs font-semibold text-slate-200 hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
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

  useEffect(() => {
    setInWorldApp(MiniKit.isInWorldApp());
    try {
      setPohVerified(localStorage.getItem("tanda:worldid-verified") === "1");
    } catch {
      // ignore storage errors
    }
  }, []);

  if (signedIn && variant !== "topbar") {
    return null;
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
        setWebNotice("Approve MetaMask or EVM wallet prompt, or visit /profile to retry.");
      } finally {
        setWebBusy(false);
      }
      return;
    }
    setWebNotice("No EVM browser wallet detected here. Open with MetaMask or scan Phone QR.");
  };

  if (signedIn && variant === "topbar") {
    if (!showPoH) return null;
    return (
      <div
        data-testid="unified-auth-dock"
        data-auth-dock="true"
        className="hidden min-[375px]:inline-flex items-center"
      >
        <Link
          href="/profile#worldid-verify"
          data-tap-tight="true"
          data-testid="auth-dock-poh"
          aria-label={pohVerified ? "World ID verified human" : "Verify human with World ID"}
          className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
            pohVerified ? "border-emerald-500/45 text-emerald-300" : ""
          }`}
        >
          <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden="true" className="shrink-0">
            <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M8 2.5C6.4 4.1 6.4 11.9 8 13.5M2.8 8H13.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
          </svg>
          <span className={compact || variant === "topbar" ? "text-[10px]" : "text-[11px]"}>PoH</span>
        </Link>
      </div>
    );
  }

  return (
    <div className={variant === "card" ? "flex flex-col items-center gap-1.5" : "inline-flex flex-col items-end"}>
      <div
        data-testid="unified-auth-dock"
        data-auth-dock="true"
        aria-label="Sign in options"
        className="inline-flex items-center gap-1"
      >
        <button
          type="button"
          data-tap-tight="true"
          data-testid="auth-dock-web"
          disabled={webBusy}
          aria-label="Sign in with MetaMask or EVM browser wallet"
          onClick={() => void handleWebClick()}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
        >
          <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden="true" className="shrink-0 text-amber-300">
            <path
              d="M2.2 4.6 5.4 2l2.6 1.8L10.6 2l3.2 2.6-.7 5.2-2.5 3.4H5.4L2.9 9.8l-.7-5.2Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
            <path d="M5.2 7.8h1.5M9.3 7.8h1.5M6.4 10.6h3.2" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
          </svg>
          <span className={compact || variant === "topbar" ? "text-[10px]" : "text-[11px]"}>Web</span>
        </button>

        {inWorldApp ? (
          <button
            type="button"
            data-tap-tight="true"
            data-testid="auth-dock-phone"
            aria-label="Sign in with World App"
            onClick={() => void walletAuth({ redirectTo: redirectPath })}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden="true" className="shrink-0 text-[#38BDF8]">
              <rect x="4" y="1.5" width="8" height="13" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.35" />
              <circle cx="8" cy="7.3" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
              <path d="M5.9 7.3h4.2M7 12h2" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            <span className={compact || variant === "topbar" ? "text-[10px]" : "text-[11px]"}>Phone</span>
          </button>
        ) : (
          <a
            href={launchUrl}
            data-tap-tight="true"
            data-testid="auth-dock-phone"
            aria-label="Open TandaBill in World App"
            onClick={(e) => {
              if (isDesktopBrowser()) {
                e.preventDefault();
                setQrOpen(true);
              }
            }}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden="true" className="shrink-0 text-[#38BDF8]">
              <rect x="4" y="1.5" width="8" height="13" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.35" />
              <circle cx="8" cy="7.3" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
              <path d="M5.9 7.3h4.2M7 12h2" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            <span className={compact || variant === "topbar" ? "text-[10px]" : "text-[11px]"}>Phone</span>
          </a>
        )}

        {showPoH && (
          <Link
            href="/profile#worldid-verify"
            data-tap-tight="true"
            data-testid="auth-dock-poh"
            aria-label={pohVerified ? "World ID verified human" : "Verify human with World ID"}
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${
              pohVerified ? "border-emerald-500/45 text-emerald-300" : ""
            }`}
          >
            <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden="true" className="shrink-0">
              <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <path d="M8 2.5C6.4 4.1 6.4 11.9 8 13.5M2.8 8H13.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
            </svg>
            <span className={compact || variant === "topbar" ? "text-[10px]" : "text-[11px]"}>PoH</span>
          </Link>
        )}
      </div>

      {webNotice && (
        <p role="status" data-testid="auth-dock-web-notice" className="text-[11px] text-amber-300">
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
