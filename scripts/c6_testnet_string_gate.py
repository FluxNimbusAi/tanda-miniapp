#!/usr/bin/env python3
"""C6 pre-submission gate v2 (WAVE3_LAUNCH_PLAN guard C6; fixes C6-D1/D2/D3, owner 12-03).

World App Store Review rejects demo/beta builds: with --mainnet, ZERO testnet strings
may exist in shipped surface when the app is built for chain 480. v2 changes:
  D1  wired into CI: .github/workflows/ci.yml runs this with MAINNET_BUILD=1 opt-in
      (Gate-4 flip); default inventory mode exits 0 and counts.
  D2  allowlist fixed: lib/, out/, scripts/, node_modules excluded (60 forge-std
      false-positives class gone); test zones excluded because tests must NAME the
      banned strings to ban them.
  D3  case-insensitive matching: \\bsepolia\\b now catches worldchain-sepolia.g.alchemy.com
      (hyphen is a word boundary), lowercase env values, and mixed-case UI copy.

Single-source law: chain copy lives ONLY in src/config/chainProfile.ts (allowlisted —
it contains both profiles by design; env selects at runtime). Any testnet string found
elsewhere with --mainnet means the cutover missed a site.
"""
import re, sys, pathlib

BANNED = [
    re.compile(r"rpc\.sepolia\.org", re.I),
    re.compile(r"\bsepolia\b", re.I),
    re.compile(r"world\s*test", re.I),
    re.compile(r"\btestnet\b", re.I),
    re.compile(r"\b4801\b"),
    re.compile(r"0xaa36a7", re.I),
]
ALLOW_SUBSTR = ("node_modules", "out/", ".next/", "lib/", "scripts/c6_testnet_string_gate",
                "__tests__", ".test.", ".golden.", "src/config/chainProfile.ts",
                "src/config/deployState.ts", "src/config/worldChainAnchors.ts",
                "src/config/tanda.ts", "docs/", "bridge/", "proofs/")
SCAN = ["src", "app", "public", ".env.production"]

def main():
    strict = "--mainnet" in sys.argv
    root = pathlib.Path(".")
    hits, scanned = [], 0
    for base in SCAN:
        d = pathlib.Path(base)
        if not d.exists():
            continue
        for p in d.rglob("*"):
            if not p.is_file() or p.suffix not in (".ts", ".tsx", ".js", ".json", ".css", ".html", ".txt", ""):
                continue
            rel = str(p).replace("\\", "/")
            if any(a in rel for a in ALLOW_SUBSTR):
                continue
            text = p.read_text(encoding="utf-8", errors="ignore")
            scanned += 1
            for pat in BANNED:
                for m in pat.finditer(text):
                    line = text[:m.start()].count("\n") + 1
                    hits.append(f"{rel}:{line}: {m.group(0)!r}")
    mode = "MAINNET STRICT" if strict else "inventory (pre-cutover)"
    print(f"C6 v2 [{mode}] — {scanned} shipped files scanned, {len(hits)} hit(s).")
    for h in hits[:30]:
        print("  ", h)
    if strict and hits:
        print("C6 GATE FAIL — testnet strings survive the 480 build. Fix the sites or the profile.")
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
