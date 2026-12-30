// C-13 (t_5bad92b7) golden: WALLET GATE launch-link builder.
// Pins the byte-exact universal + scheme forms (the two the repo already
// ships elsewhere: inviteLink.ts uses the universal form, /api/notify the
// worldapp:// form), the NEXT_PUBLIC_APP_ID precedence with fail-closed
// validation, and the safeRedirect path gate — an unsafe path must yield
// null, never a half-built link.
import { describe, expect, it } from "vitest";
import {
  buildWorldAppLaunch,
  MINI_APP_SCHEME_BASE,
  MINI_APP_UNIVERSAL_BASE,
  resolveLaunchAppId,
} from "@/lib/worldAppLaunch";
import { PORTAL_APP_ID } from "@/lib/portalAnchors";

const CANON = "app_d3f03e8bce15b7c4580069bf4ea882c2";

describe("worldAppLaunch builder (C-13)", () => {
  it("default link lands on the ONE canonical home \"/\", byte-exact pair, PORTAL_APP_ID", () => {
    // UX-TRUST fold: WA_LAUNCH_DEFAULT_PATH moved /home -> / ("/" IS Home;
    // /home is a redirect). Canonical pair + app_id pinning unchanged.
    const links = buildWorldAppLaunch();
    expect(links).not.toBeNull();
    expect(links!.universal).toBe(
      "https://world.org/mini-app?app_id=app_d3f03e8bce15b7c4580069bf4ea882c2&path=%2F",
    );
    expect(links!.scheme).toBe(
      "worldapp://mini-app?app_id=app_d3f03e8bce15b7c4580069bf4ea882c2&path=%2F",
    );
    // bases stay single-sourced, not re-literals in components
    expect(MINI_APP_UNIVERSAL_BASE).toBe("https://world.org/mini-app");
    expect(MINI_APP_SCHEME_BASE).toBe("worldapp://mini-app");
    expect(CANON).toBe(PORTAL_APP_ID);
  });

  it("query-carrying paths ride ONE encoding layer (Quick-Action contract)", () => {
    const links = buildWorldAppLaunch("/bill/0xAb?amount=12.5&who=%40walters");
    expect(links!.universal.endsWith(
      "&path=%2Fbill%2F0xAb%3Famount%3D12.5%26who%3D%2540walters",
    )).toBe(true);
  });

  it("well-formed NEXT_PUBLIC_APP_ID wins; malformed falls back to PORTAL_APP_ID", () => {
    expect(
      resolveLaunchAppId({ NEXT_PUBLIC_APP_ID: "app_feedface00000000000000000001" }),
    ).toBe("app_feedface00000000000000000001");
    for (const junk of ["app_short", "notapp_x", "app_bad!chars", "", undefined]) {
      expect(resolveLaunchAppId({ NEXT_PUBLIC_APP_ID: junk })).toBe(PORTAL_APP_ID);
    }
  });

  it("fail-closed: unsafe paths -> null (protocol-relative, scheme, empty, oversize)", () => {
    expect(buildWorldAppLaunch("//evil.example/x")).toBeNull();
    expect(buildWorldAppLaunch("https://evil.example")).toBeNull();
    expect(buildWorldAppLaunch("")).toBeNull();
    expect(buildWorldAppLaunch("/" + "a".repeat(300))).toBeNull();
    // Dot segments ride safeRedirect's documented tolerance (invite lane
    // precedent): they resolve INSIDE the mini-app router only — World App
    // never navigates a browser with this value. Not a second gate class.
    expect(buildWorldAppLaunch("/home/../etc")).not.toBeNull();
  });

  it("poison guard: retired legacy app_e691f666 falls back to PORTAL_APP_ID; primary app_d3f03e8b accepted", () => {
    // Legacy poisoned id must fall back
    expect(
      resolveLaunchAppId({ NEXT_PUBLIC_APP_ID: "app_e691f66620f3537878f639160a0e31f7" }) // retired legacy app ID
    ).toBe(PORTAL_APP_ID);
    
    // Primary id is accepted
    expect(
      resolveLaunchAppId({ NEXT_PUBLIC_APP_ID: "app_d3f03e8bce15b7c4580069bf4ea882c2" })
    ).toBe("app_d3f03e8bce15b7c4580069bf4ea882c2");
  });
});
