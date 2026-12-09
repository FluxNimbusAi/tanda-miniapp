import Image from "next/image";
import { auth } from "@/auth";
import { Page } from "@/components/PageLayout";
import { TopBar } from "@worldcoin/mini-apps-ui-kit-react";
import {
  TrustDossierStudio,
  type StudioTabId,
  type TrustLocale,
} from "@/components/TrustDossierStudio";

type RawSearchParams = Record<string, string | string[] | undefined>;

const TOPBAR_TITLES: Record<TrustLocale, string> = {
  en: "Trust Scan",
  es: "Escaneo de Confianza",
  pt: "Análise de Confiança",
  id: "Pindai Kepercayaan",
};

function firstParam(params: RawSearchParams, keys: readonly string[]): string | null {
  for (const key of keys) {
    const val = params[key];
    const str = Array.isArray(val) ? val[0] : val;
    if (typeof str === "string" && str.trim().length > 0) {
      return str.trim();
    }
  }
  return null;
}

function parseServerLocale(raw: string | null): TrustLocale {
  const cleaned = (raw ?? "").trim().toLowerCase().slice(0, 2);
  if (cleaned === "es" || cleaned === "pt" || cleaned === "id") return cleaned;
  return "en";
}

function parseServerTab(raw: string | null, hasCircleWallets: boolean): StudioTabId {
  const cleaned = (raw ?? "").trim().toLowerCase();
  if (cleaned === "circle" || cleaned === "compare" || cleaned === "roster") return "circle";
  if (cleaned === "verifier" || cleaned === "verify" || cleaned === "receipt") return "verifier";
  if (cleaned === "dossier" || cleaned === "scan" || cleaned === "wallet") return "dossier";
  return hasCircleWallets ? "circle" : "dossier";
}

// Dedicated TandaHBS Trust Scan, Circle Pre-Check, and EIP-712 Receipt Verifier route.
export default async function TrustPage({
  searchParams,
}: {
  searchParams?: Promise<RawSearchParams>;
}) {
  const [session, resolvedParams] = await Promise.all([
    auth().catch(() => null),
    searchParams ? searchParams.catch(() => ({} as RawSearchParams)) : Promise.resolve({} as RawSearchParams),
  ]);

  const viewerAddress = session?.user?.walletAddress ?? null;
  const viewerUsername =
    (session?.user as { username?: string } | undefined)?.username ?? null;

  const initialLang = parseServerLocale(firstParam(resolvedParams, ["lang", "locale"]));
  const initialQuery = firstParam(resolvedParams, ["q", "handle", "username", "address", "inspect"]);
  const rawWallets = firstParam(resolvedParams, ["wallets", "seats"]);
  const initialWallets = rawWallets
    ? rawWallets
        .split(/[\n,;]+/)
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 8)
        .join("\n")
    : null;
  const rawAmount = firstParam(resolvedParams, ["amount", "billTotalUsdc", "total"]);
  const parsedAmount = rawAmount !== null ? Number(rawAmount) : NaN;
  const initialAmount =
    rawAmount !== null &&
    /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(rawAmount) &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount <= 1_000_000
      ? rawAmount
      : null;
  const initialTab = parseServerTab(
    firstParam(resolvedParams, ["tab", "view"]),
    Boolean(initialWallets),
  );

  return (
    <Page>
      <Page.Header className="p-0">
        <TopBar
          title={TOPBAR_TITLES[initialLang]}
          startAdornment={
            <Image
              src="/brand/navbar-mark.png"
              alt="TandaBill brand mark"
              width={36}
              height={36}
              unoptimized
              className="object-contain"
              data-testid="navbar-brand-mark"
            />
          }
        />
      </Page.Header>
      <Page.Main
        className="flex flex-col gap-4 px-6 pt-3 overscroll-none"
        data-testid="tab-trust"
      >
        <TrustDossierStudio
          viewerAddress={viewerAddress}
          viewerUsername={viewerUsername}
          initialLang={initialLang}
          initialTab={initialTab}
          initialQuery={initialQuery}
          initialWallets={initialWallets}
          initialAmount={initialAmount}
        />
        {/* clearance band: rows must scroll fully past the fixed BottomStrip */}
        <div aria-hidden className="h-24 shrink-0" />
      </Page.Main>
    </Page>
  );
}
