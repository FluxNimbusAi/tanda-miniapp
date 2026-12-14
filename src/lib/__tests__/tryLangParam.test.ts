import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  TRY_UI_COPY,
  WELCOME_UI_COPY,
  normalizeConciergeLocale,
} from "@/lib/userConcierge";
import { VALID_CE_LOCALES } from "@/lib/ceKaizenAirlock";

describe("/try?lang= chrome copy (t_de9af756)", () => {
  it("TRY_UI_COPY covers every valid locale with non-empty chrome strings", () => {
    for (const loc of VALID_CE_LOCALES) {
      const ui = TRY_UI_COPY[loc];
      expect(ui.topBarTitle.length).toBeGreaterThan(0);
      expect(ui.navBackHome.length).toBeGreaterThan(0);
      expect(ui.navExplorer.length).toBeGreaterThan(0);
    }
  });

  it("nav strings mirror WELCOME_UI_COPY exactly (single-source parity)", () => {
    for (const loc of VALID_CE_LOCALES) {
      expect(TRY_UI_COPY[loc].navBackHome).toBe(WELCOME_UI_COPY[loc].navBackHome);
      expect(TRY_UI_COPY[loc].navExplorer).toBe(WELCOME_UI_COPY[loc].navExplorer);
    }
  });

  it("normalizeConciergeLocale falls back to en for garbage/missing lang", () => {
    expect(normalizeConciergeLocale("ES")).toBe("es");
    expect(normalizeConciergeLocale("pt-BR")).toBe("pt");
    expect(normalizeConciergeLocale("id")).toBe("id");
    expect(normalizeConciergeLocale("xx")).toBe("en");
    expect(normalizeConciergeLocale(undefined)).toBe("en");
    expect(normalizeConciergeLocale(["es"])).toBe("en");
  });

  // U6-C (owner 12-14, card t_9d121030): the /try demo relocated into
  // /learn (/try + /welcome 308 there carrying door/who/lang/persona).
  // Localized chrome now flows through the lang prop (WelcomeConciergeView
  // owns TRY_UI_COPY chrome); the page wires searchParams.lang -> lang.
  it("/learn page wires searchParams.lang -> demo chrome (U6-C relocation of t_de9af756)", () => {
    const src = readFileSync(
      path.join(process.cwd(), "src/app/(protected)/learn/page.tsx"),
      "utf8",
    );
    expect(src).toContain("normalizeConciergeLocale");
    expect(src).toContain("parseWelcomeParams");
    expect(src).toContain("lang={lang}");
    expect(src).toContain("initialLocale={lang}");
  });
});
