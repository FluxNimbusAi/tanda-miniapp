// BATON-C-5 (t_88047ce9) tap-floor golden: the S-29-D block must keep the
// 44px floor AND must stay inside @layer base. Regression class pinned here:
// an UNLAYERED global rule beats every Tailwind utility regardless of
// specificity — a pre-fix prod sweep measured EmptyState CTAs at 40px even
// though the authored markup carried min-h-[44px]. If the block ever drifts
// back out of the layer, or the button floor drops under 44, this fails.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  resolve(process.cwd(), "src/app/globals.css"),
  "utf8"
);

describe("S-29-D tap-target floor [t_88047ce9]", () => {
  it("button floor is >=44px", () => {
    const m = css.match(/button:not\(\[data-tap-tight\]\)\s*\{\s*min-height:\s*(\d+)px/);
    expect(m, "button tap-floor rule must exist").not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(44);
  });

  it("form-control floor is >=44px", () => {
    const m = css.match(/input,\s*select,\s*textarea\s*\{\s*min-height:\s*(\d+)px/);
    expect(m, "input/select/textarea tap-floor rule must exist").not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(44);
  });

  it("disclosure summary floor is >=44px", () => {
    const m = css.match(/summary\s*\{\s*min-height:\s*(\d+)px/);
    expect(m, "summary tap-floor rule must exist").not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(44);
  });

  it("tap-floor block lives in @layer base so utilities can override it", () => {
    const layerAt = css.indexOf("@layer base");
    const buttonAt = css.indexOf("button:not([data-tap-tight])");
    expect(layerAt, "globals.css must declare @layer base").toBeGreaterThan(-1);
    expect(buttonAt, "button floor rule must exist").toBeGreaterThan(-1);
    // The button rule must sit INSIDE the @layer base block: scan braces
    // from the layer opener until depth returns to 0, then assert the
    // button rule index falls in that range.
    const openAt = css.indexOf("{", layerAt);
    let depth = 0;
    let layerEnd = -1;
    for (let i = openAt; i < css.length; i++) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") {
        depth--;
        if (depth === 0) {
          layerEnd = i;
          break;
        }
      }
    }
    expect(layerEnd, "@layer base block must be balanced").toBeGreaterThan(openAt);
    expect(buttonAt).toBeGreaterThan(layerAt);
    expect(buttonAt).toBeLessThan(layerEnd);
  });
});
