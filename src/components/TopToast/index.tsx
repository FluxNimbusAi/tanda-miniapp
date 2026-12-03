"use client";

/**
 * M6B (t_9d4e6a12): the app's toast placement law — fixed TOP-CENTER.
 * Inside the World App iOS webview the bottom of the viewport belongs to the
 * nav strip AND to the keyboard (BottomStrip rides above both); a bottom
 * toast lands under them. Top-center is always visible. role=status keeps it
 * a polite live region; auto-dismiss is the carrier's ttl, pinned golden:
 * m6bWorldNative.golden (placement classes + testid top-toast).
 */
import { useEffect, useRef } from "react";

export const TopToast = ({
  text,
  onDismiss,
  ttl = 2600,
}: {
  text: string;
  onDismiss: () => void;
  ttl?: number;
}) => {
  const cb = useRef(onDismiss);
  cb.current = onDismiss;
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => cb.current(), ttl);
    return () => clearTimeout(t);
  }, [text, ttl]);
  if (!text) return null;
  return (
    <div
      role="status"
      data-testid="top-toast"
      className="fixed left-1/2 top-3 z-50 w-max max-w-[min(92vw,26rem)] -translate-x-1/2 rounded-full border border-sky-700/50 bg-[#10141F] px-4 py-2 text-center text-xs text-sky-100 shadow-lg"
    >
      {text}
    </div>
  );
};
