"use client";

import { useMiniKitWebView } from "@/lib/minikitWebView";

export function PageSignatureFooter({
  testId,
  creditPrefix = "~brought to you by",
}: {
  testId: string;
  creditPrefix?: string;
}) {
  const inMiniKitWebView = useMiniKitWebView();
  if (inMiniKitWebView) {
    return null;
  }

  return (
    <div
      role="contentinfo"
      data-testid={testId}
      className="mx-auto mt-8 flex min-h-[36px] w-full max-w-[1080px] items-center justify-center border-t border-slate-400/10 px-4 py-2 text-center text-xs text-slate-400"
    >
      <span>
        {creditPrefix}{" "}
        <a
          href="https://fluxnimbusai.com"
          target="_blank"
          rel="noopener noreferrer"
          data-testid="page-signature-footer-link"
          className="font-medium text-slate-300 underline-offset-2 transition hover:text-sky-300 hover:underline"
        >
          FluxNimbusAi.com
        </a>
        {" · "}
        <a
          href="/.well-known/tanda-release.json"
          data-testid="page-release-stamp"
          className="text-slate-400 underline-offset-2 transition hover:text-sky-300 hover:underline"
        >
          v3.3.3 · HBS v5.3 · Stage 2 (2→1→0)
        </a>
      </span>
    </div>
  );
}
