import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#090B10";
const SURFACE = "#111520";
const BORDER = "rgba(255, 255, 255, 0.14)";
const INK = "#F1F5F9";
const MUTED = "#A7ADC0";
const BLUE = "#56CCF2";
const MINT = "#5EEAD4";
const PINK = "#FF3B9A";

export default function TryOpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: BG,
          color: INK,
          padding: "56px",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ display: "flex", width: 18, height: 18, borderRadius: 9, background: BLUE }} />
            <div style={{ display: "flex", fontSize: 28, fontWeight: 800, letterSpacing: "0.02em" }}>
              Try TandaBill · Choose Your Own Adventure
            </div>
          </div>
          <div
            style={{
              display: "flex",
              borderRadius: 999,
              border: `1px solid ${MINT}`,
              color: MINT,
              padding: "10px 20px",
              fontSize: 22,
              fontWeight: 700,
            }}
          >
            No Wallet Needed · $0.00 MVP Fee
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ display: "flex", fontSize: 54, fontWeight: 800, lineHeight: 1.12 }}>
            Test Split Math, 72h Self-Rescue &amp; TandaHBS Growth
          </div>
          <div style={{ display: "flex", gap: 20 }}>
            <div
              style={{
                display: "flex",
                flex: 1,
                flexDirection: "column",
                gap: 8,
                background: SURFACE,
                border: `1px solid ${BORDER}`,
                borderRadius: 18,
                padding: "20px 22px",
              }}
            >
              <div style={{ display: "flex", fontSize: 20, fontWeight: 800, color: BLUE }}>
                1. Pick Role (EN · ES · PT · ID)
              </div>
              <div style={{ display: "flex", fontSize: 22, color: MUTED }}>
                Verified Human · BiStander Guest · Sponsored HBA
              </div>
            </div>
            <div
              style={{
                display: "flex",
                flex: 1,
                flexDirection: "column",
                gap: 8,
                background: SURFACE,
                border: `1px solid ${BORDER}`,
                borderRadius: 18,
                padding: "20px 22px",
              }}
            >
              <div style={{ display: "flex", fontSize: 20, fontWeight: 800, color: MINT }}>
                2. Real Split Math &amp; Chain-480
              </div>
              <div style={{ display: "flex", fontSize: 22, color: MUTED }}>
                $0.02 / $24 / $120 / $1,500 · DF1 &amp; D1 Proofs
              </div>
            </div>
            <div
              style={{
                display: "flex",
                flex: 1,
                flexDirection: "column",
                gap: 8,
                background: SURFACE,
                border: `1px solid ${BORDER}`,
                borderRadius: 18,
                padding: "20px 22px",
              }}
            >
              <div style={{ display: "flex", fontSize: 20, fontWeight: 800, color: BLUE }}>
                3. HBS &amp; Kaizen Passport
              </div>
              <div style={{ display: "flex", fontSize: 22, color: MUTED }}>
                B1 ($50) to B5 ($15,000) · [A4] 0 Penalty · PR Credit
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div
            style={{
              display: "flex",
              borderRadius: 999,
              background: PINK,
              color: BG,
              padding: "14px 30px",
              fontSize: 26,
              fontWeight: 800,
            }}
          >
            Play 60s Walkthrough -&gt;
          </div>
          <div style={{ display: "flex", fontSize: 24, color: MUTED }}>
            app.tandabill.world/try
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
