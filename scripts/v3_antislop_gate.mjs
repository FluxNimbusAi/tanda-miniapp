#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MINIAPP_ROOT = path.resolve(__dirname, "..");
const WEBSITE_ROOT = path.resolve(MINIAPP_ROOT, "../tandabill-website");

const PY_SCRIPT = String.raw`
import functools, http.server, json, os, re, signal, socketserver, subprocess, sys, threading, time, urllib.request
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
    env={**os.environ, "PORT": str(APP_PORT), "AUTH_TRUST_HOST": "true"},
    start_new_session=True,
)

report = {"gates": {}, "coordinates": {}, "heights": {}, "website": {}, "deep_links": {}, "failures": []}

def fail(gate, msg):
    report["failures"].append({"gate": gate, "msg": msg})

try:
    if not wait_http(APP_URL + "/", 40):
        raise RuntimeError("tanda-miniapp server failed to start on " + APP_URL)
    if not wait_http(WEB_URL + "/", 10):
        raise RuntimeError("tandabill-website server failed to start on " + WEB_URL)

    tabs = ["/", "/save", "/create", "/learn", "/profile"]
    viewports = [(360, 800), (390, 844), (1280, 900)]

    with sync_playwright() as p:
        browser = p.chromium.launch()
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
                        foldBottom: (launchSave || launchNew || twinCard) ? Math.round((twinCard || launchSave || launchNew).getBoundingClientRect().bottom) : null,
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
                if m["textWhiteCount"] > 0:
                    fail("G3", f"{vp_key} {tab}: text-white class count={m['textWhiteCount']}")
                if tab == "/" and not m["hasGauge"]:
                    fail("G4", f"{vp_key} /: missing home-crown-gauge SVG")
                if tab == "/save" and (not m["hasSlider"] or m["sliderApp"] != "none"):
                    fail("G4", f"{vp_key} /save: slider={m['hasSlider']} appearance={m['sliderApp']}")
                if tab == "/" and vw in (360, 390):
                    if m["foldBottom"] is None or m["foldBottom"] > vh - 64:
                        fail("G5", f"{vp_key} /: foldBottom={m['foldBottom']} > {vh - 64}")
                if m["cardsCount"] > 3:
                    fail("G6", f"{vp_key} {tab}: cardsCount={m['cardsCount']} > 3")
                if m["nested"] > 0:
                    fail("G6", f"{vp_key} {tab}: nested cards={m['nested']} > 0")
                if m["scrollW"] > m["innerW"]:
                    fail("G6", f"{vp_key} {tab}: overflow={m['scrollW']-m['innerW']}px")
                if m["mainScrollH"] > 1.5 * vh:
                    fail("G6", f"{vp_key} {tab}: mainScrollH={m['mainScrollH']} > {int(1.5*vh)} (1.5x)")
                if m["pinkBtns"] > 1:
                    fail("G7", f"{vp_key} {tab}: pinkBtns={m['pinkBtns']} > 1")
                if m["jargonHits"]:
                    fail("G6", f"{vp_key} {tab}: jargon hits={m['jargonHits']}")
                if m["maxDots"] > 1:
                    fail("G6", f"{vp_key} {tab}: maxDots={m['maxDots']} > 1")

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
                    return {
                        scrollW: document.documentElement.scrollWidth,
                        innerW: window.innerWidth,
                        bg,
                        buzz,
                    };
                }""")
                key = f"{wr}@{vw}x{vh}"
                report["website"][key] = {"overflow": max(0, wm["scrollW"] - wm["innerW"]), "bg": wm["bg"], "buzz": wm["buzz"]}
                if wm["scrollW"] > wm["innerW"]:
                    fail("G8", f"website {key}: overflow={wm['scrollW']-wm['innerW']}px")
                if wm["bg"] != "rgb(7, 10, 16)":
                    fail("G8", f"website {key}: body bg={wm['bg']} != rgb(7, 10, 16)")
                if wm["buzz"]:
                    fail("G8", f"website {key}: buzzwords={wm['buzz']}")
            ctx.close()

        # --- Gate 9: deep links & edge states ---
        ctx = browser.new_context(viewport={"width": 390, "height": 844})
        page = ctx.new_page()
        def dl_route(route):
            url = route.request.url
            if "127.0.0.1" in url:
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
            "/profile?persona=agent",
        ]
        for dl in deep_links:
            resp = page.goto(APP_URL + dl, wait_until="domcontentloaded", timeout=20000)
            page.wait_for_timeout(900)
            st = resp.status if resp else 0
            final_url = page.url.replace(APP_URL, "")
            dm = page.evaluate("""() => {
                const main = document.querySelector('main.v3-app-main') || document.querySelector('main');
                const cards = main ? [...main.querySelectorAll('.tanda-card, .tb-v3-card')].filter(el => el.offsetParent !== null) : [];
                const nested = [...document.querySelectorAll('.tanda-card .tanda-card, .tb-v3-card .tb-v3-card')].length;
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
                const shareDialogOpen = !!document.querySelector('dialog[data-testid="create-share-sheet"][open]');
                const guestInviteCard = !!document.querySelector('[data-testid="guest-table-invite-card"]');
                const agentEmbedBox = !!document.querySelector('[data-testid="trust-agent-embed-box"]');
                const trustStartCta = !!document.querySelector('[data-testid="trust-start-split-cta"]');
                const preCount = main ? main.querySelectorAll('pre').length : 0;
                return {
                    overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
                    mainScrollH: main ? Math.round(main.scrollHeight) : document.documentElement.scrollHeight,
                    cards: cards.length,
                    nested,
                    jargonHits,
                    maxDots: dotsPerCard.length ? Math.max(...dotsPerCard) : 0,
                    pinkBtns,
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
                "mainScrollH": dm["mainScrollH"],
                "cards": dm["cards"],
                "nested": dm["nested"],
                "maxDots": dm["maxDots"],
                "jargonHits": dm["jargonHits"],
            }
            if st >= 400:
                fail("G9", f"{dl}: HTTP {st}")
            if overflow > 0:
                fail("G9", f"{dl}: overflow={overflow}px")
            if dl == "/create?view=live-receipts" and not final_url.startswith("/proofs"):
                fail("G9", f"{dl}: did not redirect to /proofs (got {final_url})")
            if dl == "/create?openTable=1&seats=3" and (not dm["shareDialogOpen"] or not dm["guestInviteCard"]):
                fail("G9", f"{dl}: shareDialogOpen={dm['shareDialogOpen']} guestInviteCard={dm['guestInviteCard']}")
            if dl == "/proofs":
                if dm["jargonHits"]:
                    fail("G9", f"{dl}: jargon hits={dm['jargonHits']}")
                if dm["maxDots"] > 1:
                    fail("G9", f"{dl}: maxDots={dm['maxDots']} > 1")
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
    with open("/tmp/v3_antislop_report.json", "w") as f:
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
        os.killpg(os.getpgid(app_proc.pid), signal.SIGTERM)
        app_proc.wait(timeout=5)
    except Exception:
        try:
            os.killpg(os.getpgid(app_proc.pid), signal.SIGKILL)
        except Exception:
            pass
    httpd.shutdown()
`;

const res = spawnSync("python3", ["-c", PY_SCRIPT], {
  stdio: "inherit",
  env: {
    ...process.env,
    MINIAPP_ROOT,
    WEBSITE_ROOT,
  },
});

process.exit(res.status ?? 1);
