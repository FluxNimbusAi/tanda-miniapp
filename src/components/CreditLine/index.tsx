/**
 * M6B (t_9d4e6a12): brand credit relocated OUT of the global strip. Inside
 * the World App webview the FooterTagline self-suppresses (store overlay
 * compliance), so /profile and /guide carry the credit as ordinary page
 * content instead. Server-safe: zero client JS, static markup, renders in
 * every browser (WA users see it HERE, non-WA users also keep the strip).
 * NOT a <footer> element — DEF-4 bans it. Golden: m6bWorldNative brand-credit.
 */
export const CreditLine = ({ className = "" }: { className?: string }) => (
  <p
    data-testid="brand-credit"
    className={`py-1 text-center text-[11px] tracking-wide ${className}`}
    style={{ color: "rgba(0, 174, 239, 0.48)" }}
  >
    {/* P2A-DEVICE-3 (owner phone catch 12-15): this JSX text child carried a
        literal backslash-u escape, so the phone rendered "\u2014" as text —
        JSX children are not JS strings, no escape processing. Real em-dash now. */}
    TandaBill — brought to life by{" "}
    <a
      href="https://fluxnimbusai.com"
      target="_blank"
      rel="noreferrer"
      className="underline-offset-2 hover:underline"
      data-testid="brand-credit-link"
    >
      FluxNimbusAi.com
    </a>
  </p>
);
