#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MINIAPP_ROOT = path.resolve(__dirname, "..");
const WEBSITE_ROOT = process.env.WEBSITE_ROOT || path.resolve(MINIAPP_ROOT, "../tandabill-website");

const PY_SCRIPT = String.raw`
import functools, http.server, json, os, re, signal, socketserver, subprocess, sys, tempfile, threading, time, urllib.request
from playwright.sync_api import sync_playwright

MINIAPP = os.environ["MINIAPP_ROOT"]
WEBSITE = os.environ["WEBSITE_ROOT"]
APP_PORT = int(os.environ.get("APP_PORT", "3218"))
WEB_PORT = int(os.environ.get("WEB_PORT", "3219"))
APP_URL = f"http://127.0.0.1:{APP_PORT}"
WEB_URL = f"http://127.0.0.1:{WEB_PORT}"

def wait_http(url, timeout=30):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urllib.request.urlopen(url, timeout=3) as r:
                if r.status < 500:
                    return True
        except Exception:
            time.sleep(0.5)
    return False

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

handler = functools.partial(QuietHandler, directory=WEBSITE)
socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.TCPServer(("127.0.0.1", WEB_PORT), handler)
web_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
web_thread.start()

app_proc = subprocess.Popen(
    ["node", "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", str(APP_PORT)],
    cwd=MINIAPP,
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
    env={**os.environ, "PORT": str(APP_PORT), "AUTH_TRUST_HOST": "true", "TANDAHBS_ATTESTER_PRIVATE_KEY": os.environ.get("TANDAHBS_ATTESTER_PRIVATE_KEY") or ("0x11" + os.urandom(31).hex())},
    start_new_session=True,
)

report = {"gates": {}, "coordinates": {}, "heights": {}, "website": {}, "deep_links": {}, "failures": []}

def fail(gate, msg):
    report["failures"].append({"gate": gate, "msg": msg})

def check_g9_mainnet_480_preflight():
    chain_env = os.environ.get("NEXT_PUBLIC_TANDA_CHAIN_ID", "")
    if chain_env != "480":
        return f"NEXT_PUBLIC_TANDA_CHAIN_ID must equal '480' (got '{chain_env or 'unset'}')"
    chunks_dir = os.path.join(MINIAPP, ".next", "static", "chunks")
    if not os.path.isdir(chunks_dir):
        return "missing .next/static/chunks build output for World Chain Mainnet 480 verification"
    has_480, has_4801 = False, False
    for root, _, files in os.walk(chunks_dir):
        for fn in files:
            if not fn.endswith((".js", ".mjs")): continue
            txt = open(os.path.join(root, fn), "r", errors="ignore").read().lower()
            has_480 = has_480 or ("0x0eb13774afc2583bb75126a8f7edbd53b9eb3691" in txt)
            has_4801 = has_4801 or ("0x010872d47bd7bb001037577a15d090556bfd24c3" in txt)
    if not has_480 or has_4801:
        return f"built chunks failed World Chain 480 check (mainnet480={has_480}, sepolia4801={has_4801})"
    return None

try:
    g9_err = check_g9_mainnet_480_preflight()
    if g9_err:
        fail("G9", g9_err)
        print(f"[G9] PREFLIGHT FAIL: {g9_err}")
        sys.exit(1)
    if not wait_http(APP_URL + "/", 40):
        raise RuntimeError("tanda-miniapp server failed to start on " + APP_URL)
    if not wait_http(WEB_URL + "/", 10):
        raise RuntimeError("tandabill-website server failed to start on " + WEB_URL)

    tabs = ["/", "/save", "/create", "/learn", "/profile"]
    viewports = [(360, 800), (390, 844), (1280, 900)]

    with sync_playwright() as p:
        _pw_exe = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH")
        browser = p.chromium.launch(executable_path=_pw_exe) if _pw_exe else p.chromium.launch()
        # --- Gates 1-7: tanda-miniapp ---
        for vw, vh in viewports:
            vp_key = f"{vw}x{vh}"
            report["coordinates"][vp_key] = {}
            report["heights"][vp_key] = {}
            ctx = browser.new_context(viewport={"width": vw, "height": vh})
            page = ctx.new_page()
            # Intercept external/slow API calls to keep gate fast & deterministic
            def route_handler(route):
                url = route.request.url
                if "127.0.0.1" in url:
                    if "/api/morpho-save" in url:
                        return route.fulfill(status=200, content_type="application/json", body=json.dumps({
                            "vaults": [
                                {"assetSymbol": "USDC", "openApy": 7.21},
                                {"assetSymbol": "WLD", "openApy": 1.43},
                            ],
                            "asOfUtc": "2026-12-19T16:00:00Z",
                        }))
                    if "/api/hbs-standing" in url:
                        q = url.lower()
                        if "0x098b716b8aaf21512996dc57eb0615e2383e2f96" in q:
                            return route.fulfill(status=200, content_type="application/json", body=json.dumps({
                                "address": "0x098B716B8Aaf21512996dC57EB0615e2383E2f96",
                                "quarantined": True, "registryVeto": True, "trustScore100": 0,
                                "band": {"id": "B1", "label": "Blocked"},
                                "trustScore": {"score100": 0, "ci90Halfwidth": 0},
                            }))
                        return route.fulfill(status=200, content_type="application/json", body=json.dumps({
                            "address": "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
                            "ens": "vitalik.eth", "trustScore100": 64, "headlineScore": 64,
                            "verifiedFloor": 59.7, "assurancePct": 87,
                            "band": {"id": "B1", "label": "Public Wallet"},
                            "trustScore": {"score100": 64, "ci90Halfwidth": 4.3},
                        }))
                    if "/api/recent-splits" in url:
                        return route.fulfill(status=200, content_type="application/json", body=json.dumps({"splits": []}))
                    return route.continue_()
                return route.abort()
            page.route("**/*", route_handler)

            for tab in tabs:
                page.goto(APP_URL + tab, wait_until="domcontentloaded", timeout=20000)
                page.wait_for_timeout(450)
                m = page.evaluate("""() => {
                    const hdr = document.querySelector('header.v3-app-header');
                    const h1 = hdr ? hdr.querySelector('h1, [data-testid="v3-header-title"]') : null;
                    const main = document.querySelector('main.v3-app-main') || document.querySelector('main');
                    const cards = main ? [...main.querySelectorAll('.tanda-card, .tb-v3-card')].filter(el => el.offsetParent !== null) : [];
                    const nested = [...document.querySelectorAll('.tanda-card .tanda-card, .tb-v3-card .tb-v3-card')].length;
                    const c1 = cards[0] || null;
                    const c1Rect = c1 ? c1.getBoundingClientRect() : null;
                    const c1Style = c1 ? getComputedStyle(c1) : null;
                    const h1Rect = h1 ? h1.getBoundingClientRect() : null;
                    const hdrRect = hdr ? hdr.getBoundingClientRect() : null;
                    const bodyBg = getComputedStyle(document.body).backgroundColor;
                    const grads = [];
                    for (const el of [document.body, main, ...cards]) {
                        if (!el) continue;
                        const bg = getComputedStyle(el).backgroundImage || '';
                        if (bg && bg !== 'none' && bg.includes('gradient')) grads.push(el.className || el.tagName);
                    }
                    const pinkBtns = [...document.querySelectorAll('a, button')].filter(el => {
                        const r = el.getBoundingClientRect();
                        if (r.width === 0 || r.height === 0) return false;
                        if (r.top > window.innerHeight || r.bottom < 0) return false;
                        const bg = getComputedStyle(el).backgroundColor;
                        return bg === 'rgb(236, 72, 153)';
                    }).length;
                    const crown = document.querySelector('[data-testid="home-tandahbs-crown"]');
                    const launchNew = document.querySelector('[data-testid="home-launch-tandabill-new"]');
                    const launchSave = document.querySelector('[data-testid="home-launch-tandasave-save"]');
                    const twinCard = document.querySelector('[data-testid="home-instruments-card"]');
                    const gauge = document.querySelector('[data-testid="home-crown-gauge"]');
                    const slider = document.querySelector('input[type="range"].v3-range-slider');
                    const sliderApp = slider ? getComputedStyle(slider).appearance : null;
                    const metric = document.querySelector('[data-testid="v3-metric-value"], .v3-metric-value');
                    const metricSize = metric ? parseFloat(getComputedStyle(metric).fontSize) : null;
                    const textWhiteCount = [...document.querySelectorAll('.text-white')].length;
                    const innerTxt = (document.body.innerText || '');
                    const jargonList = ['Pure-BigInt', 'Conformal LCB', 'Glass-Box', 'Basis-Point Parity', 'Band B1'];
                    const jargonHits = jargonList.filter(j => innerTxt.toLowerCase().includes(j.toLowerCase()));
                    const dotsPerCard = cards.map(card => {
                        return [...card.querySelectorAll('*')].filter(el => {
                            const r = el.getBoundingClientRect();
                            if (r.width === 0 || r.height === 0 || r.width > 12 || r.height > 12) return false;
                            const st = getComputedStyle(el);
                            const br = st.borderRadius || '';
                            const bg = st.backgroundColor || '';
                            return (br === '50%' || parseFloat(br) >= 99) && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
                        }).length;
                    });
                    const maxDots = dotsPerCard.length ? Math.max(...dotsPerCard) : 0;
                    const badBorderColor = (c) => c === 'rgb(56, 189, 248)' || c === 'rgb(86, 204, 242)' || c === 'rgb(23, 37, 84)' || c.startsWith('rgba(56, 189, 248,') || c.startsWith('rgba(86, 204, 242,');
                    const badBorders = [];
                    for (const el of document.querySelectorAll('button, input, a.v3-companion-link, .tb-v3-companion-pill, [data-testid="guest-table-invite-card"], [data-testid="try-glass-box-toggle"]')) {
                        const r = el.getBoundingClientRect();
                        if (r.width === 0 || r.height === 0) continue;
                        const st = getComputedStyle(el);
                        const bw = Math.max(parseFloat(st.borderTopWidth)||0, parseFloat(st.borderRightWidth)||0, parseFloat(st.borderBottomWidth)||0, parseFloat(st.borderLeftWidth)||0);
                        if (bw > 0 && badBorderColor(st.borderTopColor)) {
                            badBorders.push((el.getAttribute('data-testid') || el.textContent?.trim().slice(0,20) || el.tagName) + ':' + st.borderTopColor);
                        }
                        if ((el.classList.contains('v3-companion-link') || el.classList.contains('tb-v3-companion-pill')) && st.backgroundColor === 'rgb(23, 37, 84)') {
                            badBorders.push('pill-bg-172554');
                        }
                    }
                    const truncatedCaptions = [];
                    for (const sel of ['[data-testid="home-tandahbs-crown"] p span.truncate', '[data-testid="home-launch-tandabill-new"] p']) {
                        const el = document.querySelector(sel);
                        if (el && el.scrollWidth > el.clientWidth + 1) {
                            truncatedCaptions.push(el.textContent?.trim() || sel);
                        }
                    }
                    const profileBadgeImg = document.querySelector('img[alt^="TandaHBS Shield pass"], img[alt^="Tanda Shield pass"]');
                    const profileBadgeOk = profileBadgeImg ? (profileBadgeImg.complete && profileBadgeImg.naturalWidth === 380) : null;
                    const activeNavBtn = document.querySelector('nav button[data-state="on"], div[role="group"] > button[data-state="on"], [data-active="true"]');
                    const activeNavLabel = activeNavBtn ? (activeNavBtn.innerText || '').trim() : null;
                    const activeNavColor = activeNavBtn ? getComputedStyle(activeNavBtn).color : null;
                    const instBeforeCrown = (twinCard && crown) ? Boolean(twinCard.compareDocumentPosition(crown) & Node.DOCUMENT_POSITION_FOLLOWING) : null;
                    const hasSyncing = /\\bSyncing\\b/i.test(innerTxt);
                    const saveDotEl = document.querySelector('[data-testid="save-mode-dot"]');
                    const saveDotBg = saveDotEl ? getComputedStyle(saveDotEl).backgroundColor : null;
                    const badInkButtons = [];
                    for (const el of document.querySelectorAll('a, button')) {
                        const r = el.getBoundingClientRect();
                        if (r.width === 0 || r.height === 0) continue;
                        const s = getComputedStyle(el);
                        if (s.backgroundColor === 'rgb(56, 189, 248)' || s.backgroundColor === 'rgb(247, 147, 26)') {
                            if (s.color !== 'rgb(7, 10, 16)') {
                                badInkButtons.push((el.getAttribute('data-testid') || el.textContent?.trim().slice(0,20) || el.tagName) + ':' + s.backgroundColor + '->' + s.color);
                            }
                        }
                    }
                    const pillarExpect = {
                        tandabill: 'rgb(236, 72, 153)',
                        tandasave: 'rgb(56, 189, 248)',
                        tandahbs: 'rgb(247, 147, 26)',
                    };
                    const pillarEls = [...document.querySelectorAll('[data-pillar]')].filter(el => {
                        const r = el.getBoundingClientRect();
                        return r.width > 0 && r.height > 0;
                    });
                    const badPillars = [];
                    for (const el of pillarEls) {
                        const p = el.getAttribute('data-pillar');
                        const exp = pillarExpect[p];
                        if (!exp) { badPillars.push(p + ':unknown'); continue; }
                        const s = getComputedStyle(el);
                        const match =
                            s.backgroundColor === exp ||
                            s.color === exp ||
                            (p === 'tandabill' && s.color === 'rgb(244, 114, 182)');
                        if (!match) {
                            badPillars.push((el.getAttribute('data-testid') || p) + ':' + s.backgroundColor + '/' + s.color + '!=' + exp);
                        }
                    }
                    const profileBadgeWrap = document.querySelector('[data-testid="profile-pass-badge-img"]')?.parentElement;
                    const profileCard = document.querySelector('[data-testid="profile-passport-card"]');
                    const dupAddrAboveBadge = Boolean(
                        profileBadgeWrap && profileCard &&
                        [...profileCard.querySelectorAll('h2, p')].some(el => {
                            if (!(el.compareDocumentPosition(profileBadgeWrap) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
                            return /0x[a-fA-F0-9]{4}(?:\\.\\.\\.|\\u2026)[a-fA-F0-9]{4}/.test(el.textContent || '');
                        })
                    );
                    return {
                        hdrHeight: hdrRect ? Math.round(hdrRect.height) : null,
                        h1Left: h1Rect ? Math.round(h1Rect.left) : null,
                        h1Top: h1Rect ? Math.round(h1Rect.top) : null,
                        c1Left: c1Rect ? Math.round(c1Rect.left) : null,
                        c1Top: c1Rect ? Math.round(c1Rect.top) : null,
                        c1Width: c1Rect ? Math.round(c1Rect.width) : null,
                        c1Bg: c1Style ? c1Style.backgroundColor : null,
                        c1Radius: c1Style ? c1Style.borderRadius : null,
                        c1Shadow: c1Style ? c1Style.boxShadow : null,
                        bodyBg,
                        grads,
                        cardsCount: cards.length,
                        nested,
                        scrollW: document.documentElement.scrollWidth,
                        innerW: window.innerWidth,
                        mainScrollH: main ? Math.round(main.scrollHeight) : document.documentElement.scrollHeight,
                        docScrollH: document.documentElement.scrollHeight,
                        pinkBtns,
                        hasCrown: !!crown,
                        hasGauge: !!gauge,
                        hasSlider: !!slider,
                        sliderApp,
                        metricSize,
                        textWhiteCount,
                        jargonHits,
                        maxDots,
                        badBorders,
                        truncatedCaptions,
                        profileBadgeOk,
                        activeNavLabel,
                        activeNavColor,
                        instBeforeCrown,
                        hasSyncing,
                        saveDotBg,
                        badInkButtons,
                        pillarCount: pillarEls.length,
                        badPillars,
                        dupAddrAboveBadge,
                        twinCardH: twinCard ? Math.round(twinCard.getBoundingClientRect().height) : null,
                        twinCardClipped: twinCard ? (twinCard.scrollHeight-twinCard.clientHeight > 1) : null,
                        foldBottom: (twinCard || launchSave || launchNew) ? Math.round((twinCard || launchSave || launchNew).getBoundingClientRect().bottom) : null,
                    };
                }""")
                report["coordinates"][vp_key][tab] = {
                    "hdrHeight": m["hdrHeight"], "h1Left": m["h1Left"], "h1Top": m["h1Top"],
                    "c1Left": m["c1Left"], "c1Top": m["c1Top"], "c1Width": m["c1Width"],
                }
                report["heights"][vp_key][tab] = {
                    "mainScrollH": m["mainScrollH"], "docScrollH": m["docScrollH"],
                    "ratio": round(m["mainScrollH"] / vh, 2),
                    "cards": m["cardsCount"], "nested": m["nested"],
                    "overflow": max(0, m["scrollW"] - m["innerW"]),
                    "pinkBtns": m["pinkBtns"],
                    "maxDots": m["maxDots"],
                    "jargonHits": m["jargonHits"],
                    "badBorders": m["badBorders"],
                    "activeNav": f"{m['activeNavLabel']}@{m['activeNavColor']}",
                    "foldBottom": m["foldBottom"],
                }

                # Gate checks
                if m["c1Top"] != 88:
                    fail("G1", f"{vp_key} {tab}: card1.top={m['c1Top']} != 88")
                if m["hdrHeight"] != 64:
                    fail("G1", f"{vp_key} {tab}: header.height={m['hdrHeight']} != 64")
                if vw == 1280 and m["c1Width"] != 440:
                    fail("G1", f"{vp_key} {tab}: card1.width={m['c1Width']} != 440")
                if vw == 1280 and m["c1Left"] != 420:
                    fail("G1", f"{vp_key} {tab}: card1.left={m['c1Left']} != 420 (not centered)")
                if m["c1Bg"] != "rgb(15, 20, 31)":
                    fail("G2", f"{vp_key} {tab}: card1.bg={m['c1Bg']} != rgb(15, 20, 31)")
                if m["c1Radius"] != "18px":
                    fail("G2", f"{vp_key} {tab}: card1.radius={m['c1Radius']} != 18px")
                if "inset" not in (m["c1Shadow"] or ""):
                    fail("G2", f"{vp_key} {tab}: card1 missing inset specular shadow ({m['c1Shadow']})")
                if m["grads"]:
                    fail("G2", f"{vp_key} {tab}: gradients found on {m['grads']}")
                if m["badBorders"]:
                    fail("G2", f"{vp_key} {tab}: forbidden cyan/navy borders={m['badBorders']}")
                if m["textWhiteCount"] > 0:
                    fail("G3", f"{vp_key} {tab}: text-white class count={m['textWhiteCount']}")
                if m["badInkButtons"]:
                    fail("G3", f"{vp_key} {tab}: solid Zima/Orange buttons missing #070A10 dark ink={m['badInkButtons']}")
                if m["badPillars"]:
                    fail("G3", f"{vp_key} {tab}: data-pillar RGB mismatch={m['badPillars']}")
                if tab in ("/", "/save", "/create", "/profile") and m["pillarCount"] < 1:
                    fail("G3", f"{vp_key} {tab}: expected >= 1 [data-pillar] element, got {m['pillarCount']}")
                if tab == "/profile" and m["dupAddrAboveBadge"]:
                    fail("G3", f"{vp_key} /profile: duplicate 0x address rendered above badge img")
                nav_expect = {
                    "/": ("Home", "rgb(247, 147, 26)"),
                    "/save": ("Save", "rgb(56, 189, 248)"),
                    "/create": ("New", "rgb(236, 72, 153)"),
                    "/learn": ("Learn", "rgb(255, 255, 255)"),
                    "/profile": ("Profile", "rgb(255, 255, 255)"),
                }
                exp_lbl, exp_rgb = nav_expect[tab]
                if m["activeNavLabel"] and m["activeNavLabel"] != exp_lbl:
                    fail("G3", f"{vp_key} {tab}: active nav label={m['activeNavLabel']} != {exp_lbl}")
                if m["activeNavColor"] and m["activeNavColor"] != exp_rgb:
                    fail("G3", f"{vp_key} {tab}: active nav color={m['activeNavColor']} != {exp_rgb}")
                if tab == "/":
                    if not m["hasGauge"]:
                        fail("G4", f"{vp_key} /: missing home-crown-gauge SVG")
                    if m["cardsCount"] != 2:
                        fail("G5", f"{vp_key} /: cardsCount={m['cardsCount']} != 2")
                    if m["instBeforeCrown"] is False:
                        fail("G5", f"{vp_key} /: Instruments card must precede TandaHBS Crown")
                    if m["hasSyncing"]:
                        fail("G5", f"{vp_key} /: rendered Syncing placeholder instead of seeded rates")
                if tab == "/save":
                    if not m["hasSlider"] or m["sliderApp"] != "none":
                        fail("G4", f"{vp_key} /save: slider={m['hasSlider']} appearance={m['sliderApp']}")
                    if m["hasSyncing"]:
                        fail("G4", f"{vp_key} /save: rendered Syncing placeholder instead of seeded rates")
                    if m["saveDotBg"] != "rgb(234, 179, 8)":
                        fail("G4", f"{vp_key} /save: save-mode-dot bg={m['saveDotBg']} != rgb(234, 179, 8)")
                if tab == "/" and vw == 360:
                    ssr_ctx = browser.new_context(viewport={"width": vw, "height": vh}, java_script_enabled=False)
                    ssr_page = ssr_ctx.new_page()
                    ssr_page.goto(APP_URL + "/", wait_until="load", timeout=20000)
                    ssr_card_box = ssr_page.locator('[data-testid="home-instruments-card"]').bounding_box()
                    ssr_tb_box = ssr_page.locator('[data-testid="home-launch-tandabill-new"]').bounding_box()
                    ssr_ts_box = ssr_page.locator('[data-testid="home-launch-tandasave-save"]').bounding_box()
                    ssr_ctx.close()
                    if not ssr_card_box or ssr_card_box["height"] < 120:
                        fail("G5", f"cold-SSR {vp_key} /: Card 1 rect.height={ssr_card_box['height'] if ssr_card_box else None} (need >= 120)")
                    if not ssr_tb_box or ssr_tb_box["height"] < 60 or not ssr_ts_box or ssr_ts_box["height"] < 60:
                        fail("G5", f"cold-SSR {vp_key} /: Card 1 quick links clipped tb={ssr_tb_box} ts={ssr_ts_box}")
                if tab == "/" and vw in (360, 390):
                    # t_9d121416: Card 1 (TandaBill + TandaSave twin links) must render unclipped.
                    if m["twinCardH"] is None or m["twinCardH"] < 120 or m["twinCardClipped"]:
                        fail("G5", f"{vp_key} /: Card 1 rect.height={m['twinCardH']} clipped={m['twinCardClipped']} (need >= 120, unclipped)")
                    if m["foldBottom"] is None or m["foldBottom"] > vh - 64:
                        fail("G5", f"{vp_key} /: foldBottom={m['foldBottom']} > {vh - 64}")
                    if m["truncatedCaptions"]:
                        fail("G5", f"{vp_key} /: truncated captions={m['truncatedCaptions']}")
                if m["cardsCount"] > 3:
                    fail("G6", f"{vp_key} {tab}: cardsCount={m['cardsCount']} > 3")
                if m["nested"] > 0:
                    fail("G6", f"{vp_key} {tab}: nested cards={m['nested']} > 0")
                if m["scrollW"] > m["innerW"]:
                    fail("G6", f"{vp_key} {tab}: overflow={m['scrollW']-m['innerW']}px")
                max_h = 1380 if tab == "/profile" else (950 if tab == "/learn" else int(1.5 * vh))
                if tab == "/profile" and m["cardsCount"] != 3:
                    fail("G6", f"{vp_key} /profile: cardsCount={m['cardsCount']} != 3")
                if m["mainScrollH"] > max_h:
                    fail("G6", f"{vp_key} {tab}: mainScrollH={m['mainScrollH']} > {max_h}")
                if m["pinkBtns"] > 1:
                    fail("G7", f"{vp_key} {tab}: pinkBtns={m['pinkBtns']} > 1")
                if m["jargonHits"]:
                    fail("G6", f"{vp_key} {tab}: jargon hits={m['jargonHits']}")
                max_dots_allowed = 4 if tab == "/profile" else 2 if tab == "/" else 1
                if m["maxDots"] > max_dots_allowed:
                    fail("G6", f"{vp_key} {tab}: maxDots={m['maxDots']} > {max_dots_allowed}")

            # Check /learn all 4 modes stay <= 950px at 390x844
            if vw == 390:
                page.goto(APP_URL + "/learn", wait_until="domcontentloaded", timeout=20000)
                page.wait_for_timeout(300)
                for mtid in ("learn-mode-practice", "learn-mode-pillars", "learn-mode-tanda", "learn-mode-faq"):
                    page.click(f'[data-testid="{mtid}"]')
                    page.wait_for_timeout(120)
                    lh = page.evaluate("() => Math.round((document.querySelector('main.v3-app-main') || document.querySelector('main')).scrollHeight)")
                    if lh > 950:
                        fail("G6", f"390x844 /learn ({mtid}): mainScrollH={lh} > 950")

            # Cross-tab drift check for G1
            coords = list(report["coordinates"][vp_key].values())
            for k in ("h1Left", "h1Top", "c1Left", "c1Top", "c1Width"):
                vals = {c[k] for c in coords}
                if len(vals) > 1:
                    fail("G1", f"{vp_key}: cross-tab drift on {k}: {vals}")
            ctx.close()

        # --- Gate 8: tandabill-website 7 routes x 4 viewports ---
        w_routes = ["/", "/trust/", "/proofs/", "/learn/", "/invite/", "/whitepaper/", "/monograph/"]
        for vw, vh in [(360, 800), (390, 844), (768, 1024), (1280, 900)]:
            ctx = browser.new_context(viewport={"width": vw, "height": vh})
            page = ctx.new_page()
            page.route("**/*", lambda route: route.continue_() if "127.0.0.1" in route.request.url else route.abort())
            for wr in w_routes:
                page.goto(WEB_URL + wr, wait_until="domcontentloaded", timeout=15000)
                page.wait_for_timeout(150)
                wm = page.evaluate("""() => {
                    const bg = getComputedStyle(document.body).backgroundColor;
                    const txt = (document.body.innerText || '');
                    const buzz = txt.match(/\\b(unlock|seamless ecosystem|next-gen|revolutionize|seamless)\\b/gi) || [];
                    const hasBandB1 = txt.includes('Band B1');
                    const hbsBtn = document.querySelector('.hbs-btn, .btn-hbs');
                    const hbsBtnStyle = hbsBtn ? getComputedStyle(hbsBtn) : null;
                    const pinkBtn = document.querySelector('.btn-pink');
                    const pinkBtnStyle = pinkBtn ? getComputedStyle(pinkBtn) : null;
                    return {
                        scrollW: document.documentElement.scrollWidth,
                        innerW: window.innerWidth,
                        bg,
                        buzz,
                        hasBandB1,
                        hbsBg: hbsBtnStyle ? hbsBtnStyle.backgroundColor : null,
                        hbsColor: hbsBtnStyle ? hbsBtnStyle.color : null,
                        pinkBg: pinkBtnStyle ? pinkBtnStyle.backgroundColor : null,
                    };
                }""")
                key = f"{wr}@{vw}x{vh}"
                report["website"][key] = {"overflow": max(0, wm["scrollW"] - wm["innerW"]), "bg": wm["bg"], "buzz": wm["buzz"], "hasBandB1": wm["hasBandB1"], "hbsBg": wm["hbsBg"], "pinkBg": wm["pinkBg"]}
                if wm["scrollW"] > wm["innerW"]:
                    fail("G8", f"website {key}: overflow={wm['scrollW']-wm['innerW']}px")
                if wm["bg"] != "rgb(7, 10, 16)":
                    fail("G8", f"website {key}: body bg={wm['bg']} != rgb(7, 10, 16)")
                if wm["buzz"]:
                    fail("G8", f"website {key}: buzzwords={wm['buzz']}")
                if wr in ("/", "/trust/"):
                    if wm["hasBandB1"]:
                        fail("G8", f"website {key}: contains legacy Band B1 label")
                    if wm["hbsBg"] != "rgb(247, 147, 26)" or wm["hbsColor"] != "rgb(7, 10, 16)":
                        fail("G8", f"website {key}: HBS CTA expected bg=rgb(247, 147, 26) color=rgb(7, 10, 16), got bg={wm['hbsBg']} color={wm['hbsColor']}")
                if wr == "/proofs/" and wm["pinkBg"] != "rgb(236, 72, 153)":
                    fail("G8", f"website {key}: proofs CTA expected bg=rgb(236, 72, 153), got {wm['pinkBg']}")
            ctx.close()

        # --- Gate 9: deep links & edge states ---
        ctx = browser.new_context(viewport={"width": 390, "height": 844})
        page = ctx.new_page()
        def dl_route(route):
            url = route.request.url
            if "127.0.0.1" in url or "localhost" in url:
                if "/api/hbs-standing" in url and "0x098b" in url.lower():
                    return route.fulfill(status=200, content_type="application/json", body=json.dumps({
                        "address": "0x098B716B8Aaf21512996dC57EB0615e2383E2f96",
                        "quarantined": True, "registryVeto": True, "trustScore100": 0,
                        "band": {"id": "B1", "label": "Blocked"},
                        "trustScore": {"score100": 0, "ci90Halfwidth": 0},
                    }))
                if "/api/hbs-standing" in url:
                    return route.fulfill(status=200, content_type="application/json", body=json.dumps({
                        "address": "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
                        "ens": "vitalik.eth", "trustScore100": 64, "headlineScore": 64,
                        "verifiedFloor": 59.7, "assurancePct": 87,
                        "band": {"id": "B1", "label": "Public Wallet"},
                        "trustScore": {"score100": 64, "ci90Halfwidth": 4.3},
                    }))
                return route.continue_()
            return route.abort()
        page.route("**/*", dl_route)

        # Pass 51/52/55/2.12b: check raw SVG XML from /api/badge/vitalik.eth and raw 42-char 0x addresses
        for btarget in ("vitalik.eth", "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", "0xF76b2c6eA85C30ef3562b471A1E33C8d57786D5F"):
            try:
                with urllib.request.urlopen(APP_URL + "/api/badge/" + btarget, timeout=10) as br:
                    badge_xml = br.read().decode("utf-8", errors="replace")
                if 'width="380"' not in badge_xml and "viewBox=\"0 0 380 88\"" not in badge_xml:
                    fail("G9", f"/api/badge/{btarget} SVG missing 380x88 dimensions")
                if '<rect width="380" height="88" rx="14" fill="#171E2C"/>' not in badge_xml:
                    fail("G9", f"/api/badge/{btarget} SVG missing borderless #171E2C rx=14 outer well")
                if "Floor " not in badge_xml:
                    fail("G9", f"/api/badge/{btarget} SVG missing Floor subtitle parity")
                for rect_tag in re.findall(r"<rect\b[^>]*>", badge_xml):
                    if "stroke=" in rect_tag:
                        fail("G9", f"/api/badge/{btarget} SVG rect must be borderless (found stroke=): {rect_tag}")
                for banned in ("Band B1", "BAND B1", "Pure-BigInt", "Conformal LCB", "Glass-Box", "APY", "#38BDF8", "#38bdf8"):
                    if banned in badge_xml:
                        fail("G9", f"/api/badge/{btarget} SVG contains banned string: {banned}")
                m_rect = re.search(r'<rect x="290"[^>]*/>', badge_xml)
                if not m_rect:
                    fail("G9", f"/api/badge/{btarget} SVG missing x=290 callout rect")
                else:
                    rect_tag = m_rect.group(0)
                    if 'fill="#F7931A"' not in rect_tag or 'fill-opacity="0.12"' not in rect_tag:
                        fail("G9", f"/api/badge/{btarget} SVG x=290 callout rect expected 12% #F7931A tint: {rect_tag}")
            except Exception as e:
                fail("G9", f"/api/badge/{btarget} fetch failed: {e}")

        # TBv3.2_Pass3.12: verify /api/hbs-standing verifiedFloor header/field parity and zero em/en dashes
        for starget in ("vitalik.eth", "0xF76b2c6eA85C30ef3562b471A1E33C8d57786D5F"):
            try:
                with urllib.request.urlopen(APP_URL + "/api/badge/" + starget, timeout=10) as br:
                    badge_floor = br.headers.get("X-TandaHBS-Verified-Floor")
                with urllib.request.urlopen(APP_URL + "/api/hbs-standing?q=" + starget, timeout=10) as sr:
                    hdr_floor = sr.headers.get("X-TandaHBS-Verified-Floor")
                    body_text = sr.read().decode("utf-8", errors="replace")
                if "\u2014" in body_text or "\u2013" in body_text:
                    fail("G9", f"/api/hbs-standing?q={starget} contains em/en dash")
                data = json.loads(body_text)
                if not hdr_floor:
                    fail("G9", f"/api/hbs-standing?q={starget} missing X-TandaHBS-Verified-Floor header")
                else:
                    if str(data.get("verifiedFloor")) != str(float(hdr_floor)) and f"{float(data.get('verifiedFloor', -1)):.1f}" != hdr_floor:
                        fail("G9", f"/api/hbs-standing?q={starget} verifiedFloor={data.get('verifiedFloor')} != header {hdr_floor}")
                    if f"{float(data.get('trustScore', {}).get('verifiedFloor', -1)):.1f}" != hdr_floor:
                        fail("G9", f"/api/hbs-standing?q={starget} trustScore.verifiedFloor != header {hdr_floor}")
                    if f"{float(data.get('fairnessAudit', {}).get('verifiedFloor', -1)):.1f}" != hdr_floor:
                        fail("G9", f"/api/hbs-standing?q={starget} fairnessAudit.verifiedFloor != header {hdr_floor}")
                    if badge_floor and not data.get("degraded") and hdr_floor != badge_floor:
                        fail("G9", f"/api/hbs-standing?q={starget} floor={hdr_floor} != /api/badge floor={badge_floor}")
            except Exception as e:
                fail("G9", f"/api/hbs-standing?q={starget} check failed: {e}")

        deep_links = [
            "/try",
            "/create?openTable=1&seats=3",
            "/proofs",
            "/create?view=live-receipts",
            "/bills/0x7bA9a0e4D5F3BeF62B656904DF7d51fa1e21dd49",
            "/trust/vitalik.eth",
            "/trust/vitalik.eth?persona=agent",
            "/trust/0x098B716B8Aaf21512996dC57EB0615e2383E2f96",
            "/?minikit_sim=1",
            "/profile",
            "/profile?persona=agent",
        ]
        for dl in deep_links:
            resp = page.goto(APP_URL + dl, wait_until="domcontentloaded", timeout=20000)
            page.wait_for_timeout(1000)
            st = resp.status if resp else 0
            final_url = page.url.replace(APP_URL, "")
            if dl in ("/profile", "/trust/vitalik.eth"):
                try:
                    page.wait_for_function(
                        "() => { const i = document.querySelector('img[alt^=\"TandaHBS Shield pass\"], img[alt^=\"Tanda Shield pass\"]'); return i && i.complete && i.naturalWidth > 0; }",
                        timeout=6000,
                    )
                except Exception:
                    pass
            dm = page.evaluate("""() => {
                const main = document.querySelector('main.v3-app-main') || document.querySelector('main');
                const cards = main ? [...main.querySelectorAll('.tanda-card, .tb-v3-card')].filter(el => el.offsetParent !== null) : [];
                const c1Rect = cards[0] ? cards[0].getBoundingClientRect() : null;
                const nested = [...document.querySelectorAll('.tanda-card .tanda-card, .tb-v3-card .tb-v3-card, dialog.v3-detail-sheet .tanda-card, dialog.v3-detail-sheet .tb-v3-card')].length;
                const txt = (document.body.innerText || '');
                const jargonList = ['Pure-BigInt', 'Conformal LCB', 'Glass-Box', 'Basis-Point Parity', 'Band B1'];
                const jargonHits = jargonList.filter(j => txt.toLowerCase().includes(j.toLowerCase()));
                const dotsPerCard = cards.map(card => {
                    return [...card.querySelectorAll('*')].filter(el => {
                        const r = el.getBoundingClientRect();
                        if (r.width === 0 || r.height === 0 || r.width > 12 || r.height > 12) return false;
                        const s = getComputedStyle(el);
                        const br = s.borderRadius || '';
                        const bg = s.backgroundColor || '';
                        return (br === '50%' || parseFloat(br) >= 99) && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
                    }).length;
                });
                const pinkBtns = [...document.querySelectorAll('a, button')].filter(el => {
                    const r = el.getBoundingClientRect();
                    if (r.width === 0 || r.height === 0) return false;
                    return getComputedStyle(el).backgroundColor === 'rgb(236, 72, 153)';
                }).length;
                const badBorderColor = (c) => c === 'rgb(56, 189, 248)' || c === 'rgb(86, 204, 242)' || c === 'rgb(23, 37, 84)' || c.startsWith('rgba(56, 189, 248,') || c.startsWith('rgba(86, 204, 242,');
                const badBorders = [];
                for (const el of document.querySelectorAll('button, input, a.v3-companion-link, .tb-v3-companion-pill, [data-testid="guest-table-invite-card"], [data-testid="try-glass-box-toggle"]')) {
                    const r = el.getBoundingClientRect();
                    if (r.width === 0 || r.height === 0) continue;
                    const s = getComputedStyle(el);
                    const bw = Math.max(parseFloat(s.borderTopWidth)||0, parseFloat(s.borderRightWidth)||0, parseFloat(s.borderBottomWidth)||0, parseFloat(s.borderLeftWidth)||0);
                    if (bw > 0 && badBorderColor(s.borderTopColor)) {
                        badBorders.push((el.getAttribute('data-testid') || el.textContent?.trim().slice(0,20) || el.tagName) + ':' + s.borderTopColor);
                    }
                    if ((el.classList.contains('v3-companion-link') || el.classList.contains('tb-v3-companion-pill')) && s.backgroundColor === 'rgb(23, 37, 84)') {
                        badBorders.push('pill-bg-172554');
                    }
                }
                const img = document.querySelector('img[alt^="TandaHBS Shield pass"], img[alt^="Tanda Shield pass"]');
                const badgeNatW = img ? img.naturalWidth : null;
                const badgeComplete = img ? img.complete : null;
                const shareDialogOpen = !!document.querySelector('dialog[data-testid="create-share-sheet"][open]');
                const guestInviteCard = !!document.querySelector('[data-testid="guest-table-invite-card"]');
                const agentEmbedBox = !!document.querySelector('[data-testid="trust-agent-embed-box"]');
                const trustStartCta = !!document.querySelector('[data-testid="trust-start-split-cta"]');
                const preCount = main ? main.querySelectorAll('pre').length : 0;
                const flatNestedBorders = [];
                for (const el of document.querySelectorAll('[data-testid="bill-roster"] li, [data-testid="bill-roster"] [data-testid="bill-consensus-heartbeat"], [data-testid="userinfo-passport-card"] *, [data-testid="try-dinner-table-hero"] [data-testid="try-glass-box-panel"], [data-testid="try-dinner-table-hero"] [data-testid="try-glass-box-toggle"]')) {
                    const r = el.getBoundingClientRect();
                    if (r.width === 0 || r.height === 0) continue;
                    const s = getComputedStyle(el);
                    const bw = Math.max(parseFloat(s.borderTopWidth)||0, parseFloat(s.borderRightWidth)||0, parseFloat(s.borderBottomWidth)||0, parseFloat(s.borderLeftWidth)||0);
                    if (bw > 0) flatNestedBorders.push(el.getAttribute('data-testid') || el.tagName);
                }
                return {
                    overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
                    mainScrollH: main ? Math.round(main.scrollHeight) : document.documentElement.scrollHeight,
                    c1Top: c1Rect ? Math.round(c1Rect.top) : null,
                    cards: cards.length,
                    nested,
                    flatNestedBorders,
                    jargonHits,
                    maxDots: dotsPerCard.length ? Math.max(...dotsPerCard) : 0,
                    pinkBtns,
                    badBorders,
                    badgeNatW,
                    badgeComplete,
                    shareDialogOpen,
                    guestInviteCard,
                    agentEmbedBox,
                    trustStartCta,
                    preCount,
                    txt,
                };
            }""")
            overflow = dm["overflow"]
            report["deep_links"][dl] = {
                "status": st,
                "final": final_url,
                "overflow": overflow,
                "c1Top": dm["c1Top"],
                "mainScrollH": dm["mainScrollH"],
                "cards": dm["cards"],
                "nested": dm["nested"],
                "flatNestedBorders": dm["flatNestedBorders"],
                "maxDots": dm["maxDots"],
                "jargonHits": dm["jargonHits"],
                "badBorders": dm["badBorders"],
                "badgeNatW": dm["badgeNatW"],
            }
            if st >= 400:
                fail("G9", f"{dl}: HTTP {st}")
            if overflow > 0:
                fail("G9", f"{dl}: overflow={overflow}px")
            if dm["badBorders"]:
                fail("G9", f"{dl}: forbidden cyan/navy borders={dm['badBorders']}")
            if dm["flatNestedBorders"]:
                fail("G9", f"{dl}: nested borders inside flattened zone={dm['flatNestedBorders']}")
            if dl == "/create?view=live-receipts" and not final_url.startswith("/proofs"):
                fail("G9", f"{dl}: did not redirect to /proofs (got {final_url})")
            if dl == "/create?openTable=1&seats=3" and (not dm["shareDialogOpen"] or not dm["guestInviteCard"]):
                fail("G9", f"{dl}: shareDialogOpen={dm['shareDialogOpen']} guestInviteCard={dm['guestInviteCard']}")
            if dl == "/proofs":
                if dm["jargonHits"]:
                    fail("G9", f"{dl}: jargon hits={dm['jargonHits']}")
                if dm["maxDots"] > 1:
                    fail("G9", f"{dl}: maxDots={dm['maxDots']} > 1")
                if "Settled receipts appear here as they finalize" in dm["txt"]:
                    fail("G9", f"{dl}: cold load showed empty fallback instead of snapshot receipts")
            if dl == "/profile":
                if not dm["badgeComplete"] or dm["badgeNatW"] != 380:
                    fail("G9", f"{dl}: badge img complete={dm['badgeComplete']} naturalWidth={dm['badgeNatW']} != 380")
            if dl == "/bills/0x7bA9a0e4D5F3BeF62B656904DF7d51fa1e21dd49":
                if dm["c1Top"] != 88:
                    fail("G9", f"{dl}: card1.top={dm['c1Top']} != 88")
                if dm["nested"] > 0:
                    fail("G9", f"{dl}: nested={dm['nested']} > 0")
                if "We could not find this bill" in dm["txt"]:
                    fail("G9", f"{dl}: Canary bill rendered missing instead of snapshot ticket")
                if "Paid out" not in dm["txt"] and "Settled" not in dm["txt"]:
                    fail("G9", f"{dl}: Canary bill did not render settled/paid-out status")
            if dl == "/trust/vitalik.eth":
                if dm["cards"] != 2:
                    fail("G9", f"{dl}: cards={dm['cards']} != 2")
                if dm["nested"] > 0:
                    fail("G9", f"{dl}: nested={dm['nested']} > 0")
                if dm["mainScrollH"] > 1150:
                    fail("G9", f"{dl}: mainScrollH={dm['mainScrollH']} > 1150")
                if dm["preCount"] > 0 or dm["agentEmbedBox"]:
                    fail("G9", f"{dl}: human view rendered embed boxes (pre={dm['preCount']}, box={dm['agentEmbedBox']})")
                if dm["jargonHits"]:
                    fail("G9", f"{dl}: jargon hits={dm['jargonHits']}")
                if dm["maxDots"] > 1:
                    fail("G9", f"{dl}: maxDots={dm['maxDots']} > 1")
                if not dm["badgeComplete"] or dm["badgeNatW"] != 380:
                    fail("G9", f"{dl}: badge img complete={dm['badgeComplete']} naturalWidth={dm['badgeNatW']} != 380")
            if dl == "/trust/vitalik.eth?persona=agent":
                if not dm["agentEmbedBox"] or dm["preCount"] < 2:
                    fail("G9", f"{dl}: agentEmbedBox={dm['agentEmbedBox']} preCount={dm['preCount']}")
            if "0x098B" in dl:
                if "Band B1" in dm["txt"]:
                    fail("G9", f"{dl}: Score-0 veto leaked Band B1")
                if dm["trustStartCta"] or dm["pinkBtns"] > 0:
                    fail("G9", f"{dl}: Score-0 veto kept CTA (trustStartCta={dm['trustStartCta']}, pinkBtns={dm['pinkBtns']})")
        ctx.close()
        browser.close()

    # Gate 10: summarize
    for g in ["G1","G2","G3","G4","G5","G6","G7","G8","G9"]:
        gf = [x for x in report["failures"] if x["gate"] == g]
        report["gates"][g] = "PASS" if not gf else f"FAIL ({len(gf)})"
    report["gates"]["G10"] = "PASS"
    with open(os.path.join(tempfile.gettempdir(), "v3_antislop_report.json"), "w") as f:
        json.dump(report, f, indent=2)

    print("=== V3.0 ANTI-SLOP 10-POINT GATE ===")
    for g, st in report["gates"].items():
        print(f"  {g}: {st}")
    print("\n--- 390x844 Coordinates & Heights ---")
    for t in tabs:
        c = report["coordinates"]["390x844"][t]
        h = report["heights"]["390x844"][t]
        print(f"  {t:8s} hdr={c['hdrHeight']} h1=({c['h1Left']},{c['h1Top']}) c1=({c['c1Left']},{c['c1Top']},{c['c1Width']}w) scrollH={h['mainScrollH']}px ({h['ratio']}x) cards={h['cards']} pink={h['pinkBtns']} ovf={h['overflow']}px foldB={h['foldBottom']}")
    if report["failures"]:
        print("\n--- FAILURES ---")
        for fl in report["failures"][:40]:
            print(f"  [{fl['gate']}] {fl['msg']}")
        sys.exit(1)
    print("\nALL 10/10 GATES PASS")
finally:
    try:
        if hasattr(os, "killpg"):
            os.killpg(os.getpgid(app_proc.pid), signal.SIGTERM)
            app_proc.wait(timeout=5)
        else:
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(app_proc.pid)], capture_output=True)
    except Exception:
        try:
            if hasattr(os, "killpg"):
                os.killpg(os.getpgid(app_proc.pid), signal.SIGKILL)
            else:
                subprocess.run(["taskkill", "/F", "/T", "/PID", str(app_proc.pid)], capture_output=True)
        except Exception:
            pass
    httpd.shutdown()
`;

const tmpPy = path.join(os.tmpdir(), `v3_antislop_runner_${process.pid}.py`);
fs.writeFileSync(tmpPy, PY_SCRIPT, "utf8");
let status = 1;
try {
  const res = spawnSync(process.env.PYTHON_BIN || (process.platform === "win32" ? "python" : "python3"), [tmpPy], {
    stdio: "inherit",
    env: {
      ...process.env,
      MINIAPP_ROOT,
      WEBSITE_ROOT,
    },
  });
  if (res.error) {
    console.error("v3_antislop_gate spawnSync error:", res.error);
  }
  status = res.status ?? 1;
} finally {
  try {
    fs.unlinkSync(tmpPy);
  } catch {}
}
process.exit(status);
