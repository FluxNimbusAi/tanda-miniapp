"""M6B-WORLD-NATIVE-POLISH (t_9d4e6a12) + #237 follow-up (t_12cb3ff8) — World Store Content Card.

Spec (GURU_MASTER_DIRECTIVE_20261203 §4.1 item 6; docs.world.org app-guidelines):
  public/brand/store-content-card-1035x720.png — 345x240 CSS px @3x = 1035x720 PNG,
  ZERO embedded text, zero border radius, ZERO metadata chunks, bottom 94 CSS px
  (=282 card px) clear with a subtle blur gradient for World App's native
  title/subtitle overlay. Aesthetic: dark-glass + electric-blue/pink shield.

THE #236 DEFECT THIS FIXES: the delivered card baked the TANDA BILL wordmark —
the official shield IS wordmark art (docs/assets/shield_official.jpg), so pasting
it verbatim violated the zero-text law. Flux ruling (B): strict text-free.
Disposition: the generator now REMOVES the nine wordmark glyph components
(connected-component analysis, bright mask TH=18, letter-window containment) from
the keyed official mark. Removal is processing, never authoring — brand law holds:
the shield comes from the OFFICIAL source file only (same edge-floodfill keying as
brand_regen.py; thresh 24 absorbs JPEG ringing; GaussianBlur 0.8 kills the charcoal
halo). The dark interior of the shield already keys transparent (it shares the
background tone), so the wordmark-free shield reads as dark glass.

Machine-checked laws (fail-closed, this script refuses to ship a violation):
  * exactly 9 wordmark glyph components erased (>=2000px, fully inside the letter
    window x[0.13,0.87] y[0.23,0.72], h<=0.25, w<=0.32 of the mark);
  * post-erase recheck at TH=18: zero glyph-sized components remain in the window;
  * IHDR dims == 1035x720; PNG chunk walk finds no tEXt/iTXt/zTXt/eXIf/tIME;
  * clear band rows 438..720 carry no pixel brighter than lum 90 (overlay zone).

Placement law: the mark's opaque bbox sits fully ABOVE the clear band (card
y < 438) and horizontally centered, so the store overlay never collides with art.
Background is the Night Ledger #090B10 canvas with a restrained top-down gradient
plus a subtle blurred falloff INTO the clear band — chrome, not decoration.

Runtime note: pure-Python component analysis over the 970x1092 keyed mark takes
~2-4 minutes on this host. Deterministic given the same source bytes.
"""
import hashlib
import pathlib
import sys
from PIL import Image, ImageDraw, ImageFilter, PngImagePlugin

W, H = 1035, 720            # @3x of 345x240
CLEAR_BAND = 282            # bottom 94 CSS px @3x — store overlay zone
ART_FLOOR = H - CLEAR_BAND  # 438 — art must stay above this
CARD = (
    pathlib.Path(__file__).resolve().parent.parent
    / "public" / "brand" / "store-content-card-1035x720.png"
)
DEFAULT = [
    pathlib.Path.home() / "agent-bench/tanda-sync/docs/assets/shield_official.jpg",
    pathlib.Path.home() / "agent-bench/tanda-sync/docs/assets/shield_official.png",
]

# Letter window (fractions of the keyed mark bbox) + glyph classification.
WX0, WX1, WY0, WY1 = 0.13, 0.87, 0.23, 0.72
# Sweep window: the glyph bboxes measured at TH=18 (x[0.140,0.853] y[0.251,0.707])
# padded ~2px. Every opaque pixel inside it goes transparent — letter cores,
# outlines, halos and JPEG embossing alike. The ring's inner edge sits >=19px
# clear of this rectangle at every crossing row, so the sweep can never nick
# the outline; the star ends at y=0.220, above the sweep top.
SX0, SX1, SY0, SY1 = 0.138, 0.855, 0.245, 0.709
GLYPH_MIN_PX = 2000
GLYPH_MAX_H, GLYPH_MAX_W = 0.25, 0.32
TH_ERASE, TH_VERIFY = 18, 18


def lum(r, g, b):
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def key_official_mark(src: pathlib.Path) -> Image.Image:
    """Same edge-floodfill keying as brand_regen.py — processing, never authoring."""
    if not src.exists():
        raise SystemExit(f"BLOCKED: official artwork not at {src} - no fabricated brand art (owner law).")
    im = Image.open(src).convert("RGBA")
    SENT = (255, 0, 255, 255)
    if im.getchannel("A").getextrema() == (255, 255):  # opaque JPEG source: edge-key the background
        w, h = im.size
        for xy in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1),
                   (w // 2, 0), (0, h // 2), (w - 1, h // 2), (w // 2, h - 1)]:
            ImageDraw.floodfill(im, xy, SENT, thresh=24)
        px = im.load()
        mask = Image.new("L", (w, h))
        mp = mask.load()
        for y in range(h):
            for x in range(w):
                mp[x, y] = 0 if px[x, y] == SENT else 255
        mask = mask.filter(ImageFilter.GaussianBlur(0.8))
        im.putalpha(mask)
    bbox = im.getchannel("A").getbbox()
    if bbox is None:
        raise SystemExit("BLOCKED: keying produced a fully-transparent mark - source unreadable.")
    if bbox == (0, 0, im.size[0], im.size[1]):
        raise SystemExit("BLOCKED: tight-crop bbox equals full frame - keying no-opped (brand_regen lesson).")
    return im.crop(bbox)


def bright_components(px, mw, mh, th):
    """8-connected components over {alpha>128 and lum>th}. Returns list of
    (size, x0, y0, x1, y1, [pixel indices])."""
    bright = bytearray(mw * mh)
    for y in range(mh):
        row = y * mw
        for x in range(mw):
            r, g, b, a = px[x, y]
            if a > 128 and lum(r, g, b) > th:
                bright[row + x] = 1
    seen = bytearray(mw * mh)
    comps = []
    for start in range(mw * mh):
        if not bright[start] or seen[start]:
            continue
        stack = [start]
        seen[start] = 1
        pts = []
        minx = maxx = start % mw
        miny = maxy = start // mw
        while stack:
            i = stack.pop()
            x, y = i % mw, i // mw
            pts.append(i)
            if x < minx: minx = x
            if x > maxx: maxx = x
            if y < miny: miny = y
            if y > maxy: maxy = y
            for dy in (-1, 0, 1):
                ny = y + dy
                if not 0 <= ny < mh:
                    continue
                for dx in (-1, 0, 1):
                    nx = x + dx
                    if 0 <= nx < mw:
                        j = ny * mw + nx
                        if bright[j] and not seen[j]:
                            seen[j] = 1
                            stack.append(j)
        comps.append((len(pts), minx, miny, maxx, maxy, pts))
    return comps


def classify_glyphs(comps, mw, mh):
    """Wordmark glyphs: bright components fully inside the letter window with
    letter-scale size. The ring spans the full frame and the star sits above
    the window — neither can ever match."""
    return [
        c for c in comps
        if c[0] >= GLYPH_MIN_PX
        and WX0 <= c[1] / mw and c[3] / mw <= WX1
        and WY0 <= c[2] / mh and c[4] / mh <= WY1
        and (c[4] - c[2]) / mh <= GLYPH_MAX_H
        and (c[3] - c[1]) / mw <= GLYPH_MAX_W
    ]


def strip_wordmark(mark: Image.Image) -> Image.Image:
    """Remove the TANDA BILL wordmark from the keyed official mark."""
    mw, mh = mark.size
    px = mark.load()
    comps = bright_components(px, mw, mh, TH_ERASE)
    glyphs = classify_glyphs(comps, mw, mh)
    if len(glyphs) != 9:
        raise SystemExit(
            f"REFUSE: expected 9 wordmark glyphs (TANDA+BILL), classified {len(glyphs)} "
            f"— source changed; re-measure the letter window before shipping."
        )
    glyph_ids = {id(c) for c in glyphs}
    erased = set()
    for c in glyphs:
        erased.update(c[5])
    for i in erased:
        x, y = i % mw, i // mw
        r, g, b, _ = px[x, y]
        px[x, y] = (r, g, b, 0)

    # Residue sweep: a luminance mask alone leaves the glyphs' dark outlines and
    # JPEG embossing readable as ghosts (caught in the #237 vision audit). Every
    # still-opaque pixel inside the letter-tight sweep rectangle goes
    # transparent EXCEPT pixels of (or 1px adjacent to) surviving structure
    # components — the rings and star, size >= GLYPH_MIN_PX — so the sweep can
    # never nick the outline where its AA fragments graze the rectangle.
    protected = bytearray(mw * mh)
    for c in comps:
        if id(c) in glyph_ids or c[0] < GLYPH_MIN_PX:
            continue
        for i in c[5]:
            protected[i] = 1
    dilated = bytearray(mw * mh)
    for i in range(mw * mh):
        if not protected[i]:
            continue
        x, y = i % mw, i // mw
        for dy in (-1, 0, 1):
            ny = y + dy
            if not 0 <= ny < mh:
                continue
            for dx in (-1, 0, 1):
                nx = x + dx
                if 0 <= nx < mw:
                    dilated[ny * mw + nx] = 1
    swept = 0
    x0, x1 = int(SX0 * mw), int(SX1 * mw)
    y0, y1 = int(SY0 * mh), int(SY1 * mh)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            j = y * mw + x
            if dilated[j]:
                continue
            r, g, b, a = px[x, y]
            if a > 0:
                px[x, y] = (r, g, b, 0)
                swept += 1
    print(f"residue sweep: {swept} px cleared inside letter window")
    # Machine recheck: no glyph-scale bright component may remain in the window.
    left = [
        c for c in bright_components(px, mw, mh, TH_VERIFY)
        if c[0] >= GLYPH_MIN_PX
        and WX0 <= c[1] / mw and c[3] / mw <= WX1
        and WY0 <= c[2] / mh and c[4] / mh <= WY1
    ]
    if left:
        raise SystemExit(f"REFUSE: {len(left)} glyph-scale bright components survive in the letter window.")
    print(f"wordmark stripped: {len(glyphs)} glyphs, {len(erased)} px erased")
    return mark


def main() -> None:
    src = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else next((p for p in DEFAULT if p.exists()), DEFAULT[0])
    mark = strip_wordmark(key_official_mark(src))

    # Night Ledger canvas: #090B10 top -> #10141F at the clear-band edge, flat
    # below (the overlay zone stays the calmest region of the card).
    base_top, base_mid = (9, 11, 16), (16, 20, 31)
    card = Image.new("RGB", (W, H), base_top)
    px = card.load()
    for y in range(H):
        t = min(y, ART_FLOOR) / ART_FLOOR
        row = tuple(int(base_top[i] + (base_mid[i] - base_top[i]) * t) for i in range(3))
        for x in range(W):
            px[x, y] = row

    # Mark: max 300px tall, centered at x, top-biased so the whole opaque bbox
    # lands above the clear band.
    scale = 300 / mark.size[1]
    art = mark.resize((max(1, int(mark.size[0] * scale)), 300), Image.LANCZOS)
    ax = (W - art.size[0]) // 2
    ay = 124  # 124+300=424 <= 438 clear-band top (post-refuse fix: 150 breached it)
    if ay + art.size[1] > ART_FLOOR:
        raise SystemExit(f"REFUSE: mark bottom {ay + art.size[1]} breaches clear band top {ART_FLOOR}.")
    card.paste(art, (ax, ay), art)

    # Post-checks (brand_regen law, text-free amendment): the wordmark-free mark
    # has a transparent center BY DESIGN (dark glass), so the old center probe is
    # replaced by ring-integrity probes: the outer ring's top vertex must be
    # opaque and the surviving opaque area must be in the ring+star band.
    ap = art.load()
    aw, ah = art.size
    if ap[aw // 2, 2][3] < 200:
        raise SystemExit("REFUSE: ring top vertex not opaque — keying/erase damaged the outline.")
    opaque = sum(1 for y in range(ah) for x in range(aw) if ap[x, y][3] > 128)
    if not 12000 <= opaque <= 60000:
        raise SystemExit(f"REFUSE: mark opaque area {opaque} outside ring+star band [12000,60000].")

    # Subtle blur gradient INTO the clear band: a heavily blurred strip straddling
    # the band edge, faded over the first 140 band rows. Keeps rows 438..720 free
    # of any art/text while giving the overlay zone a soft frosted falloff.
    strip = card.crop((0, ART_FLOOR - 70, W, ART_FLOOR + 70)).filter(ImageFilter.GaussianBlur(28))
    sp = strip.load()
    for j in range(min(140, CLEAR_BAND)):
        alpha = 46 * (1 - j / 140.0) / 255.0
        y = ART_FLOOR + j
        for x in range(W):
            r0, g0, b0 = px[x, y]
            r1, g1, b1 = sp[x, j][:3]
            px[x, y] = (
                int(r0 + (r1 - r0) * alpha),
                int(g0 + (g1 - g0) * alpha),
                int(b0 + (b1 - b0) * alpha),
            )

    # Clear-band law: no pixel brighter than lum 90 in the overlay zone.
    hot = sum(1 for y in range(ART_FLOOR, H) for x in range(W) if lum(*px[x, y]) > 90)
    if hot:
        raise SystemExit(f"REFUSE: {hot} bright pixels intrude into the clear band.")

    CARD.parent.mkdir(parents=True, exist_ok=True)
    meta = PngImagePlugin.PngInfo()  # EMPTY — the zero-metadata law: no tEXt/iTXt chunks
    card.save(CARD, "PNG", optimize=True, pnginfo=meta)

    d = CARD.read_bytes()
    # IHDR verify — PNG signature is 8 bytes, then 4-byte length + "IHDR" (12..16),
    # so width/height big-endian live at bytes 16..24 (M6B attempt-1 4-byte-offset fix).
    assert d[16:24] == (1035).to_bytes(4, "big") + (720).to_bytes(4, "big"), "IHDR dims mismatch"
    # Chunk walk — zero-metadata law.
    banned = {b"tEXt", b"iTXt", b"zTXt", b"eXIf", b"tIME"}
    i, seen_chunks = 8, []
    while i < len(d):
        ln = int.from_bytes(d[i:i + 4], "big")
        typ = d[i + 4:i + 8]
        seen_chunks.append(typ.decode("ascii", "ignore"))
        if typ in banned:
            raise SystemExit(f"REFUSE: metadata chunk {typ} present in shipped PNG.")
        i += 12 + ln
    print(f"chunks: {sorted(set(seen_chunks))}")
    print(f"store-content-card-1035x720.png Bytes:{len(d)} sha256:{hashlib.sha256(d).hexdigest()}")
    print(f"source: {src.name} Bytes:{src.stat().st_size} sha256:{hashlib.sha256(src.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    main()
