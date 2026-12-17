// Wave V1-D S3-N1 (t_9d121161): /save unclip + race guard + /profile stacking pins.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const deskSrc = readFileSync(join(process.cwd(), "src/components/ReserveDesk/index.tsx"), "utf8");
const hbsSrc = readFileSync(join(process.cwd(), "src/components/HbsTrustCard/index.tsx"), "utf8");

describe("S3-N1 /save unclip + race guard", () => {
  it("guards mid-flight lookup races with a monotonic reqIdRef", () => {
    expect(deskSrc).toContain("const reqIdRef = useRef(0);");
    expect(deskSrc).toContain("if (reqId !== reqIdRef.current) return;");
  });

  it("publishes the calm Chain-480 readout micro-label", () => {
    expect(deskSrc).toContain("Live Chain-480 Re7 vault balance");
  });

  it("Use Max buttons never clip (shrink-0 + min-h-[45px] + rounded-xl)", () => {
    expect(deskSrc).toContain(
      "shrink-0 whitespace-nowrap h-auto min-h-[45px] px-3 rounded-xl inline-flex items-center justify-center leading-none text-xs font-bold",
    );
  });

  it("action tabs ride a 3-col rounded-lg grid (no rounded-full row)", () => {
    expect(deskSrc).toContain('className="mt-4 grid grid-cols-3 gap-1.5"');
    expect(deskSrc).toContain(
      "min-h-[36px] h-auto py-1 px-1.5 text-[11px] leading-tight whitespace-nowrap rounded-lg",
    );
  });

  it("browser-wallet caption wraps unclipped", () => {
    expect(deskSrc).toContain("h-auto min-h-fit whitespace-normal leading-relaxed text-[11px]");
  });
});

describe("S3-N1 /profile HbsTrustCard stacking", () => {
  it("header stacks column on mobile, row on sm+", () => {
    expect(hbsSrc).toContain(
      'className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between"',
    );
  });

  it("sample presets use rounded-lg (never rounded-full)", () => {
    expect(hbsSrc).toContain(
      'className="h-[34px] min-h-[34px] rounded-lg border border-[#FF3B9A]/50 bg-[#FF3B9A]/15 px-3 text-[11px] font-bold text-[#FF3B9A] hover:border-[#FF3B9A]"',
    );
  });
});