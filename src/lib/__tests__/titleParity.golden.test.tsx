// @vitest-environment jsdom
// KZ title-parity golden (Harley CRITICAL-ITEMS spec for #525): RouteTitleSync
// is the single client document-title choke point; this golden asserts the
// document title equals the routeTitleMatrix string per route at settled DOM,
// closes the null-resolver coverage on /trust surfaces, and proves the matrix
// strings carry no horse prefix (the hydrated horse class is external to repo).
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ROUTE_TITLES, resolveClientDocumentTitle } from "@/lib/routeTitleMatrix";
import { RouteTitleSync } from "@/components/RouteTitleSync";

const CASES: Array<[string, string]> = [
  ["/", ROUTE_TITLES.home],
  ["/profile", ROUTE_TITLES.profile],
  ["/bills/0x0000000000000000000000000000000000000000", ROUTE_TITLES.billsDetail],
  ["/proofs", ROUTE_TITLES.proofs],
  ["/explorer", ROUTE_TITLES.explorer],
  ["/save", ROUTE_TITLES.save],
  ["/learn", ROUTE_TITLES.learn],
  ["/create", ROUTE_TITLES.create],
  ["/create?view=my-splits", ROUTE_TITLES.mySplits],
  ["/create#live-proofs", ROUTE_TITLES.proofs],
  ["/trust/", ROUTE_TITLES.trust],
  ["/trust/0x0000000000000000000000000000000000000000", ROUTE_TITLES.trust],
];

describe("route title parity golden (#525 spec)", () => {
  afterEach(() => {
    cleanup();
  });

  it("matrix strings carry no horse prefix", () => {
    for (const value of Object.values(ROUTE_TITLES)) {
      expect(value.includes("🐴")).toBe(false);
    }
  });

  it("resolver covers the trust surfaces instead of returning null", () => {
    expect(resolveClientDocumentTitle("/trust/")).toBe(ROUTE_TITLES.trust);
    expect(resolveClientDocumentTitle("/trust/0xabc")).toBe(ROUTE_TITLES.trust);
  });

  it.each(CASES)("document title equals matrix string at %s", (path, expected) => {
    window.history.pushState(null, "", path);
    render(<RouteTitleSync />);
    expect(document.title).toBe(expected);
  });
});