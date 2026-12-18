"use client";

import { ReactNode } from "react";
import { useMiniKitWebView } from "@/lib/minikitWebView";

export function MiniKitHeaderClearance({ children }: { children: ReactNode }) {
  const inMiniKitWebView = useMiniKitWebView();
  return (
    <div
      data-minikit-clearance={inMiniKitWebView ? "true" : undefined}
      className={
        inMiniKitWebView
          ? "tb-page-band flex w-full flex-col pr-[96px] min-[640px]:mx-auto min-[640px]:max-w-[720px] min-[960px]:max-w-[1080px] min-[960px]:px-8 min-[960px]:pr-[96px]"
          : "tb-page-band flex w-full flex-col min-[640px]:mx-auto min-[640px]:max-w-[720px] min-[960px]:max-w-[1080px] min-[960px]:px-8"
      }
    >
      {children}
    </div>
  );
}
