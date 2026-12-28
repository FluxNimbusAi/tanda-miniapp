#!/usr/bin/env python3
"""SSOT parity check: single source scripts/ssot.json, fail-closed.
Checks: banned terms (allowlist-aware incl. negative test assertions), retired miniapp ids,
and user-visible band-cap drift across src/, app/, public/, and docs/. No network, no deps."""
import json, os, re, sys, pathlib

ROOT = pathlib.Path(os.environ.get("SSOT_ROOT") or pathlib.Path(__file__).resolve().parent.parent)
SSOT = json.loads((ROOT / "scripts" / "ssot.json").read_text(encoding="utf-8"))
TEXT_GLOBS = (".html", ".js", ".ts", ".tsx", ".json", ".md", ".yml")
SKIP_DIRS = {".git", "node_modules", ".next", "build", "scripts", "cache", "out", "coverage", ".worktrees"}


def is_allowed(text: str, pos: int, end: int, sents: list[re.Pattern]) -> bool:
    for lo in range(max(0, pos - 160), pos):
        if text[lo] in "\n.!?" or (text[lo] == "<" and text[lo:lo+2] != "</"):
            start = lo
            break
    else:
        start = max(0, pos - 160)
    hi = text.find("\n", end)
    hi = min(len(text), end + 160) if hi < 0 else min(hi + 40, end + 160)
    window = text[start:hi].lower()
    return any(p.search(window) for p in sents)


def match_term(text: str, term: str):
    ascii_fold = text.lower()
    t = term.lower()
    start = 0
    while True:
        i = ascii_fold.find(t, start)
        if i < 0:
            return
        yield i
        start = i + 1




def scan_law_s0_user_copy(rel: str, text: str, violations: list[str]) -> None:
    """Strict Law S0 scanner for user-visible copy in TS/TSX files.

    Fails on em/en dashes (U+2014/U+2013 or escaped), HTML entities (&mdash;, &ndash;),
    prose double hyphens (--), and prose spaced hyphens (word - word) in string literals,
    template expressions, and JSX text segments. Comments are ignored. RegExp character
    classes containing "/^[" are skipped to avoid false positives on sanitizers.
    """
    # Blank RegExp character-class lines like /^[/ ...] to avoid sanitizer regex false positives,
    # but keep scanning non-regex strings in the same file.
    text = "\n".join("" if "/^[" in ln else ln for ln in text.splitlines())

    # Tokenize comments and string/template literals in a single pass so comments are ignored
    # Pattern matches: // line comment, /* block comment */, "string", 'string', `template`
    token_pattern = re.compile(
        r"(//[^\n]*|/\*.*?\*/|\"(?:\\.|[^\"\\])*\"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)",
        re.DOTALL
    )

    def is_prose_double_hyphen(literal: str, pos: int) -> bool:
        """Check if -- at position pos in literal is NOT a CSS variable, BEM class, CLI flag, SQL comment, or HTML comment."""
        # Detect SQL context for exemption gating
        is_sql = bool(re.search(r"\bSELECT\b[\s\S]*\bFROM\b", literal))
        # Extract the token around the -- (look for word boundaries)
        start = pos
        end = pos + 2
        # Expand to find the full token (alphanumeric, underscore, hyphen)
        while start > 0 and re.match(r"[a-zA-Z0-9_-]", literal[start - 1]):
            start -= 1
        while end < len(literal) and re.match(r"[a-zA-Z0-9_-]", literal[end]):
            end += 1
        token = literal[start:end]

        # CSS variable: --foo or --font-name (starts with -- followed by letter/underscore)
        if re.match(r"^--[a-zA-Z_][a-zA-Z0-9_-]*$", token):
            return False
        # BEM class block--mod (e.g., block--modifier, has word--word pattern)
        if re.search(r"[a-zA-Z0-9_-]+--[a-zA-Z0-9_-]+", token):
            return False
        # CLI flag: --flag (starts with -- followed by letter)
        if re.match(r"^--[a-zA-Z][a-zA-Z0-9_-]*$", token):
            return False
        # SQL comment exemption: only when is_sql is True
        if is_sql:
            ctx_start = max(0, pos - 10)
            ctx_end = min(len(literal), pos + 20)
            context = literal[ctx_start:ctx_end]
            if re.search(r"(^|\s)--\s+[A-Za-z]", context):
                return False
        # HTML comment: <!-- ... -->
        if "<!--" in literal or "-->" in literal:
            return False
        # Otherwise, it's a prose double hyphen
        return True

    def check_literal(literal: str) -> list[str]:
        """Check a string/template literal for Law S0 violations."""
        issues = []
        # Check for U+2014 (em dash), U+2013 (en dash), escaped versions, and HTML entities
        if re.search(r"[\u2014\u2013]|\\u2014|\\u2013|&mdash;|&ndash;", literal):
            issues.append("em/en dash or entity")

        # Check for prose double hyphens (any -- token that is not allowed)
        # Skip if the literal content is just "--" (placeholder/empty state indicator)
        # Strip quotes to get the actual content
        content = literal
        if content.startswith('"') and content.endswith('"'):
            content = content[1:-1]
        elif content.startswith("'") and content.endswith("'"):
            content = content[1:-1]
        elif content.startswith('`') and content.endswith('`'):
            content = content[1:-1]

        if content == "--":
            pass  # Allow standalone -- as placeholder
        else:
            for match in re.finditer(r"--", literal):
                if is_prose_double_hyphen(literal, match.start()):
                    issues.append("prose double hyphen")
                    break

        # Check for prose spaced hyphens: [A-Za-z0-9,)\]]\s+-\s+[A-Za-z0-9(\[\$]
        # Exclude SQL arithmetic patterns only when is_sql is True
        is_sql_spaced = bool(re.search(r"\bSELECT\b[\s\S]*\bFROM\b", literal))
        if re.search(r"[A-Za-z0-9,\)\]]\s+-\s+[A-Za-z0-9\(\[\$]", literal):
            if not (is_sql_spaced and re.search(r"[a-zA-Z_][a-zA-Z0-9_.]*\s+-\s+[a-zA-Z_][a-zA-Z0-9_.]*", literal)):
                issues.append("prose spaced hyphen")

        return issues

    # Scan all string/template literals
    for match in token_pattern.finditer(text):
        token = match.group(0)
        # Skip comments
        if token.startswith("//") or token.startswith("/*"):
            continue

        # For template literals, replace ${...} expressions with "EXPR" to avoid flagging JS arithmetic
        if token.startswith("`"):
            # Replace ${...} with EXPR (non-greedy match for nested braces)
            token = re.sub(r"\$\{[^}]*\}", "EXPR", token)

        issues = check_literal(token)
        for issue in issues:
            violations.append(f"{rel}: Law S0 violation ({issue}) in literal")

    # For .tsx files, scan JSX text segments >([^<>{}=]+)< after blanking comments, strings, and arrows
    if rel.endswith(".tsx"):
        # Blank out comments, string literals, and => arrows
        blanked = token_pattern.sub(lambda m: " " * len(m.group(0)), text)
        blanked = re.sub(r"=>", "  ", blanked)

        # Scan JSX text segments >([^<>{}=]+)< for violations
        jsx_pattern = re.compile(r">([^<>{}=]+)<")
        for match in jsx_pattern.finditer(blanked):
            segment = match.group(1)
            issues = check_literal(segment)
            for issue in issues:
                violations.append(f"{rel}: Law S0 violation ({issue}) in JSX text")


def main() -> int:
    banned = SSOT["banned_terms"]
    sents = [re.compile(p, re.I) for p in SSOT["allowlist_patterns"]]
    archive_files = set(SSOT.get("archive_exempt_files", []))
    retired = SSOT.get("retired_miniapp_ids", [])
    live_id = SSOT["miniapp_id"]
    allowed_ids = {live_id} | set(SSOT.get("portal_anchor_ids", [])) | set(retired)
    violations = []
    for f in ROOT.rglob("*"):
        if not f.is_file() or f.suffix not in TEXT_GLOBS:
            continue
        rel = f.relative_to(ROOT).as_posix()
        if any(d in f.parts for d in SKIP_DIRS):
            continue
        if rel in archive_files or rel.startswith("bridge/"):
            continue
        try:
            text = f.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        # Law S0 scanner for user-visible copy in TS/TSX files
        if rel.startswith("src/") and f.suffix in (".ts", ".tsx"):
            parts = f.parts
            if ("__tests__" not in parts and "__snapshots__" not in parts 
                and ".test." not in f.name):
                scan_law_s0_user_copy(rel, text, violations)


        for term in banned:
            for i in match_term(text, term):
                if not is_allowed(text, i, i + len(term), sents):
                    violations.append(f"{rel}: banned '{term}' @ {i}")
        for rid in retired:
            idx = text.find(rid)
            if idx >= 0:
                ctx = text[max(0, idx - 300):idx + len(rid) + 120].lower()
                if not any(w in ctx for w in ("retired", "quarantined", "voided", "rotation", "superseded", "self_correction")):
                    violations.append(f"{rel}: retired miniapp id {rid[:12]}.. without 'retired' context")
        for wrong in ("25/100/500/1000/3000", "25, 100, 500, 1000, 3000"):
            if wrong in text and "wrong" not in text[max(0, text.find(wrong)-300):text.find(wrong)+len(wrong)+100].lower():
                violations.append(f"{rel}: WRONG BiStander cap sequence '{wrong}' (canonical 25/100/300/500/500)")
        ids = set(re.findall(r"app_[a-f0-9]{32}", text))
        bad_ids = ids - allowed_ids
        for b in sorted(bad_ids):
            violations.append(f"{rel}: unknown miniapp id {b[:12]}.. (SSOT allowlist law)")
    if violations:
        print("SSOT PARITY FAIL:")
        [print("  " + v) for v in violations]
        return 1
    print("SSOT parity OK (banned terms allowlist-clean, ids single-valued)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
