import type { Metadata } from "next";

export const ROUTE_TITLES = {
  home: "TandaBill · Split Bills in Escrow on World Chain",
  profile: "Passport & Standing · TandaBill",
  billsDetail: "Protected Escrow Split · TandaBill",
  mySplits: "My Splits · TandaBill",
  proofs: "Live Receipts · TandaBill",
  explorer: "Live World Chain Receipts · TandaBill",
  save: "TandaSave Reserves · TandaBill",
  create: "Multi-Sig Split · TandaBill",
  learn: "Learn & Simulate · TandaBill",
  trust: "TandaBureau Card · TandaBill",
} as const;

export function resolveClientDocumentTitle(
  pathname: string,
  search = "",
  hash = "",
): string | null {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized === "/") {
    return ROUTE_TITLES.home;
  }
  if (normalized === "/profile") {
    return ROUTE_TITLES.profile;
  }
  if (normalized.startsWith("/bills/")) {
    return ROUTE_TITLES.billsDetail;
  }
  if (normalized === "/proofs") {
    return ROUTE_TITLES.proofs;
  }
  if (normalized === "/explorer") {
    return ROUTE_TITLES.explorer;
  }
  if (normalized === "/create" || normalized === "/new") {
    const view = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("view");
    if (view === "live-receipts") {
      return ROUTE_TITLES.explorer;
    }
    if (view === "my-splits") {
      return ROUTE_TITLES.mySplits;
    }
    if (hash === "#live-proofs") {
      return ROUTE_TITLES.proofs;
    }
    return ROUTE_TITLES.create;
  }
  if (normalized === "/circles") {
    return ROUTE_TITLES.create;
  }
  if (normalized === "/save") {
    return ROUTE_TITLES.save;
  }
  if (normalized === "/learn") {
    return ROUTE_TITLES.learn;
  }
  if (normalized.startsWith("/trust")) {
    return ROUTE_TITLES.trust;
  }
  return null;
}

export function buildCreateRouteMetadata(view?: string | null): Metadata {
  if (view === "live-receipts") {
    return {
      title: ROUTE_TITLES.explorer,
      description:
        "Inspect live World Chain Mainnet (480) settled escrow splits, transaction receipts, and creator standing on TandaBill.",
      openGraph: {
        title: ROUTE_TITLES.explorer,
        description:
          "Live World Chain Mainnet (480) escrow settlements and creator standing receipts.",
        url: "https://app.tandabill.world/create?view=live-receipts",
      },
      twitter: {
        card: "summary_large_image",
        title: ROUTE_TITLES.explorer,
        description:
          "Inspect live World Chain Mainnet (480) settled escrow splits and creator standing.",
      },
    };
  }

  if (view === "my-splits") {
    return {
      title: ROUTE_TITLES.mySplits,
      description:
        "Your TandaBill splits, created or invited, held in non-custodial escrow until settled or auto-refunded after 72 hours.",
      openGraph: {
        title: ROUTE_TITLES.mySplits,
        description:
          "Your split history on World Chain (480), held safely per bill until settled or refunded.",
        url: "https://app.tandabill.world/create?view=my-splits",
      },
      twitter: {
        card: "summary_large_image",
        title: ROUTE_TITLES.mySplits,
        description:
          "Your TandaBill splits in non-custodial escrow on World Chain (480).",
      },
    };
  }

  return {
    title: ROUTE_TITLES.create,
    description:
      "Create a protected split: lock seats in escrow, everyone pays their share, and funds move only when every seat confirms.",
    openGraph: {
      title: ROUTE_TITLES.create,
      description:
        "Lock seats in escrow and split the tab: money moves only when every seat confirms.",
      url: "https://app.tandabill.world/create",
    },
    twitter: {
      card: "summary_large_image",
      title: ROUTE_TITLES.create,
      description:
        "Create a protected split: lock seats in escrow, everyone pays their share, and funds move only when every seat confirms.",
    },
  };
}
