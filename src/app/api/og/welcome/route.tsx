import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { qrSvg } from "@/lib/qrSvg";
import {
  buildDualDoorInviteLinks,
  parseWelcomeParams,
  WELCOME_UI_COPY,
} from "@/lib/userConcierge";

export const runtime = "nodejs";

const BG = "#090B10";
const SURFACE = "#111520";
const SURFACE_2 = "#171C2B";
const LINE = "#1F2636";
const FG = "#F1F5F9";
const MUTED = "#A7ADC0";
const PINK = "#FF3B9A";
const BLUE = "#56CCF2";
const MINT = "#5EEAD4";
const WHITE = "#FFFFFF";

const DOOR_PILL: Record<"tandabill" | "trust" | "both", string> = {
  tandabill: "DOOR 1 · TANDABILL ESCROW",
  trust: "DOOR 2 · TANDAHBS 6-CHAIN TRUST",
  both: "DUAL-DOOR INVITE · CHAIN 480",
};

function safeQr(url: string): { d: string; size: number } {
  try {
    return qrSvg(url, { modulePx: 4 });
  } catch {
    return qrSvg("https://app.tandabill.world/welcome", { modulePx: 4 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const sp: Record<string, string | undefined> = {
      door: req.nextUrl.searchParams.get("door") ?? undefined,
      who: req.nextUrl.searchParams.get("who") ?? undefined,
      lang: req.nextUrl.searchParams.get("lang") ?? undefined,
    };
    const parsed = parseWelcomeParams(sp);
    const links = buildDualDoorInviteLinks({
      door: parsed.door,
      inviterHandle: parsed.who,
      locale: parsed.lang,
    });
    const ui = WELCOME_UI_COPY[parsed.lang];
    const headline =
      parsed.door === "trust"
        ? ui.heroTitleTrust
        : parsed.door === "tandabill"
          ? ui.heroTitleBill
          : ui.heroTitleBoth;
    const inviterLine = parsed.who
      ? `@${parsed.who} ${ui.heroEyebrowInvited}`
      : ui.heroEyebrowDefault;
    const qr = safeQr(links.canonicalWelcomeUrl);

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
            color: FG,
            padding: "52px 56px",
            fontFamily: "system-ui, -apple-system, sans-serif",
          }}
        >
          {/* Header Row */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div
                style={{
                  display: "flex",
                  width: 24,
                  height: 24,
                  borderRadius: 7,
                  background: PINK,
                }}
              />
              <div
                style={{
                  display: "flex",
                  fontSize: 28,
                  fontWeight: 800,
                  letterSpacing: "0.02em",
                }}
              >
                TandaBill · TandaHBS
              </div>
            </div>
            <div
              style={{
                display: "flex",
                padding: "8px 18px",
                borderRadius: 999,
                background: SURFACE_2,
                border: `1px solid ${LINE}`,
                fontSize: 18,
                fontWeight: 700,
                color: BLUE,
              }}
            >
              {DOOR_PILL[parsed.door]}
            </div>
          </div>

          {/* Center Hero + QR */}
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 32,
              width: "100%",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 14,
                maxWidth: 820,
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: 22,
                  fontWeight: 700,
                  color: PINK,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                }}
              >
                {inviterLine}
              </div>
              <div
                style={{
                  display: "flex",
                  fontSize: 48,
                  fontWeight: 800,
                  lineHeight: 1.15,
                  color: FG,
                }}
              >
                {headline}
              </div>
              <div
                style={{
                  display: "flex",
                  fontSize: 23,
                  lineHeight: 1.35,
                  color: MUTED,
                }}
              >
                {links.shareText}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: 16,
                borderRadius: 20,
                background: WHITE,
              }}
            >
              <svg width={qr.size} height={qr.size} viewBox={`0 0 ${qr.size} ${qr.size}`}>
                <rect width={qr.size} height={qr.size} fill={WHITE} />
                <path d={qr.d} fill={BG} />
              </svg>
            </div>
          </div>

          {/* Footer Proof Strip */}
          <div
            style={{
              display: "flex",
              gap: 16,
              width: "100%",
            }}
          >
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: 4,
                padding: "14px 18px",
                borderRadius: 14,
                background: SURFACE,
                border: `1px solid ${LINE}`,
              }}
            >
              <div style={{ display: "flex", fontSize: 16, color: MUTED }}>
                Live Protocol Fee
              </div>
              <div style={{ display: "flex", fontSize: 22, fontWeight: 700, color: MINT }}>
                $0.00 (0 bps)
              </div>
            </div>
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: 4,
                padding: "14px 18px",
                borderRadius: 14,
                background: SURFACE,
                border: `1px solid ${LINE}`,
              }}
            >
              <div style={{ display: "flex", fontSize: 16, color: MUTED }}>
                Escrow Safety
              </div>
              <div style={{ display: "flex", fontSize: 22, fontWeight: 700, color: BLUE }}>
                claimSettlement() · 72h Self-Rescue
              </div>
            </div>
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: 4,
                padding: "14px 18px",
                borderRadius: 14,
                background: SURFACE,
                border: `1px solid ${LINE}`,
              }}
            >
              <div style={{ display: "flex", fontSize: 16, color: MUTED }}>
                6-Chain Entry
              </div>
              <div style={{ display: "flex", fontSize: 22, fontWeight: 700, color: FG }}>
                Zero Wallet Check First
              </div>
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        headers: {
          "Cache-Control": "public, max-age=300, s-maxage=1800, stale-while-revalidate=86400",
        },
      },
    );
  } catch {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
            background: BG,
            color: FG,
            gap: 16,
            padding: 48,
          }}
        >
          <div style={{ display: "flex", fontSize: 48, fontWeight: 800, color: PINK }}>
            TandaBill · TandaHBS Trust
          </div>
          <div style={{ display: "flex", fontSize: 26, color: MUTED }}>
            app.tandabill.world/welcome · $0.00 Fee · 72h Self-Rescue
          </div>
        </div>
      ),
      { width: 1200, height: 630 },
    );
  }
}
