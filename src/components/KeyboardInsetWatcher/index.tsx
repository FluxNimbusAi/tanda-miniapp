"use client";

// M6B (t_9d4e6a12): ONE source of truth for iOS keyboard overlap. When the
// soft keyboard opens, visualViewport.height shrinks while window.innerHeight
// stays full-height; the delta is published as --kb-inset on <html>. The
// fixed BottomStrip lifts by it (className arbitrary value) and every
// main[data-b6-scroller] bottom padding absorbs it (globals.css, rule patched
// in place so baton6Glass's prefix pin survives). No visualViewport support
// (desktop, old engines) => no-op, never a throw.
import { useEffect } from "react";

/** A viewport shrink SMALLER than this is browser chrome sliding away, not a
 *  keyboard — the inset must not fire for it (iOS Safari resize noise). */
export const CHROME_THRESHOLD = 90;

export function KeyboardInsetWatcher() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const apply = () => {
      const gap = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      root.style.setProperty("--kb-inset", `${gap > CHROME_THRESHOLD ? gap : 0}px`);
      root.style.setProperty("--vv-bottom-offset", `${gap > 0 && gap <= CHROME_THRESHOLD ? gap : 0}px`);
    };
    const rafId = window.requestAnimationFrame(apply);
    vv.addEventListener("resize", apply);
    vv.addEventListener("scroll", apply);
    return function cleanupKeyboardInset() {
      window.cancelAnimationFrame(rafId);
      vv.removeEventListener("resize", apply);
      vv.removeEventListener("scroll", apply);
      root.style.setProperty("--kb-inset", "0px");
      root.style.setProperty("--vv-bottom-offset", "0px");
    };
  }, []);
  return null;
}
