// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const nav = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/try",
}));
vi.mock("@/lib/signInIntent", () => ({
  signInAtIntent: vi.fn(async () => {}),
}));

import { AdventureJourney } from "@/components/AdventureJourney";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.lang = "en";
});

describe("/try?lang= i18n pre-set (t_de9af756)", () => {
  it("hydrates ES entry copy on FIRST render from initialLocale (no pill tap)", () => {
    render(<AdventureJourney initialLocale="es" defaultOpen steppedScreens headingAs="h1" />);
    expect(screen.getByTestId("track-quick")).toHaveTextContent("Explorar en 60s · 3 Pasos");
    expect(screen.getByTestId("track-epic")).toHaveTextContent("Guia Completa (5 Capitulos)");
    expect(screen.getByTestId("cyoa-locale-es")).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement.lang).toBe("es");
  });

  it("defaults to EN and keeps html lang in sync", () => {
    render(<AdventureJourney defaultOpen steppedScreens headingAs="h1" />);
    expect(screen.getByTestId("track-quick")).toHaveTextContent("I'm Interested · Show Me More");
    expect(document.documentElement.lang).toBe("en");
  });

  it("pre-sets ID and pill switch keeps html lang in sync", () => {
    render(<AdventureJourney initialLocale="id" defaultOpen steppedScreens headingAs="h1" />);
    expect(screen.getByTestId("track-quick")).toHaveTextContent("Jelajahi 60d · 3 Langkah");
    expect(document.documentElement.lang).toBe("id");
    fireEvent.click(screen.getByTestId("cyoa-locale-pt"));
    expect(document.documentElement.lang).toBe("pt");
    expect(screen.getByTestId("track-quick")).toHaveTextContent("Explorar em 60s · 3 Passos");
  });
});
