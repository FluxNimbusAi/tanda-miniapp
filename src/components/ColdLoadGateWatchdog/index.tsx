"use client";
// P0-A COLD-LOAD GATE FIX (2026-12-18, Flux command): the route-level Suspense
// fallback in src/app/loading.tsx arms its 10s named-exit timeout via useEffect,
// which never runs on initial-load streaming because the fallback ships as
// static HTML. This watchdog mounts at the ROOT layout (always hydrated early,
// same placement class as TrackOpen and KeyboardInsetWatcher) and arms the same
// 10s budget against the static gate, flipping the html class that CSS uses to
// reveal the pre-rendered named exit (tb-cold-timeout).
import { useEffect } from "react";

const COLD_LOAD_TIMEOUT_MS = 10000;

export default function ColdLoadGateWatchdog() {
  useEffect(() => {
    const t = setTimeout(() => {
      const gate = document.querySelector('[data-testid="route-loading"]');
      const root = document.documentElement;
      if (gate && !root.classList.contains("tb-cold-timeout")) {
        root.classList.add("tb-cold-timeout");
      }
    }, COLD_LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, []);
  return null;
}