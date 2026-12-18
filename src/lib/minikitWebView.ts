"use client";

import { useEffect, useState } from "react";
import { MiniKit } from "@worldcoin/minikit-js";

type MiniKitWindow = Window & {
  __TANDA_MINIKIT_SIM__?: boolean;
  __TANDA_MINIKIT_USER__?: { username?: string | null };
};

export function isMiniKitWebView(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as MiniKitWindow;
  if (w.__TANDA_MINIKIT_SIM__ === true) return true;
  try {
    if (new URLSearchParams(window.location.search).get("minikit_sim") === "1") {
      return true;
    }
  } catch {
    // ignore malformed location query
  }
  try {
    if (typeof MiniKit?.isInstalled === "function" && MiniKit.isInstalled() === true) {
      return true;
    }
  } catch {
    // ignore SDK guard error outside World App
  }
  return false;
}

export function getMiniKitUsername(): string | null {
  try {
    const sdkHandle = (MiniKit as { user?: { username?: string | null } } | undefined)?.user?.username;
    if (typeof sdkHandle === "string" && sdkHandle.trim()) {
      return sdkHandle.trim().replace(/^@+/, "");
    }
  } catch {
    // ignore SDK read error
  }
  if (typeof window !== "undefined") {
    const simHandle = (window as MiniKitWindow).__TANDA_MINIKIT_USER__?.username;
    if (typeof simHandle === "string" && simHandle.trim()) {
      return simHandle.trim().replace(/^@+/, "");
    }
  }
  return null;
}

export function useMiniKitWebView(): boolean {
  const [inWebView, setInWebView] = useState(false);

  useEffect(() => {
    const active = isMiniKitWebView();
    setInWebView(active);
    if (typeof document !== "undefined") {
      if (active) {
        document.documentElement.dataset.minikitWebview = "true";
      } else {
        delete document.documentElement.dataset.minikitWebview;
      }
    }
  }, []);

  return inWebView;
}
