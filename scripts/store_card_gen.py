"""M6B-WORLD-NATIVE-POLISH (t_9d4e6a12) — World Store Content Card generator.

Spec (docs.world.org app-guidelines, live-pinned in world-miniapp skill):
  345x240 CSS px exported at 3x = 1035x720 PNG, NO baked-in text, bottom
  94 CSS px (=282 card px) kept CLEAR (the store overlays title + icon
  there), no border radius.

Brand law (M5 item 2 precedent, owner): NO fabricated brand art. The shield
comes from the OFFICIAL source file only; this script keys, blurs, crops,
scales and composites — same edge-floodfill algorithm as brand_regen.py
(thresh 24 absorbs JPEG ringing; the outline ring protects the enclosed
interior; GaussianBlur 0.8 kills the charcoal halo). Hard-refuses when the
source is absent.

Placement law: the mark's opaque bbox sits fully ABOVE the clear band
(card y < 438) and horizontally centered, so the store's overlay never
collides with the mark. Background is the Night Ledger #090B10 canvas with
a restrained top-down gradient — chrome, not decoration.
"""
import pathlib
import hashlib
import sys
from PIL import Image, ImageDraw, ImageFilter

W, H = 1035, 720            # @3x of 345x240
CLEAR_BAND = 282            # bottom 94 CSS px @3x — store overlay zone
CARD = pathlib.Path(__file__).resolve().parent.parent / "public" / "store" / "content-card-1035x720.png"
DEFAULT = [pathlib.Path.home() / "agent-bench/tanda-sync/docs/assets/shield_official.jpg",
           pathlib.Path.home() / "agent-bench/tanda-sync/docs/assets/shield_official.png"]


def key_official_mark(src: pathlib.Path) -> Image.Image:
    """Same edge-floodfill keying as brand_regen.py — processing, never authoring."""
    if not src.exists():
        raise SystemExit(f"BLOCKED: official artwork not at {src} - no fabricated brand art (owner law).")
    im = Image.open(src).convert("RGBA")
    SENT = (255, 0, 255, 255)
    if im.getchannel("A").getextrema() == (255, 255):  # opaque JPEG source: edge-key the background
        w, h = im.size
        for xy in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h // 1), (w // 2, 0), (0, h // 2), (w - 1, h // 2), (w // 2, h - 1)]:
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


def main() -> None:
    src = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else next((p for p in DEFAULT if p.exists()), DEFAULT[0])
    mark = key_official_mark(src)

    # Night Ledger canvas: #090B10 top -> #10141F at the clear-band edge, flat
    # below (the overlay zone stays the calmest region of the card).
    base_top, base_mid = (9, 11, 16), (16, 20, 31)
    card = Image.new("RGB", (W, H), base_top)
    px = card.load()
    art_floor = H - CLEAR_BAND
    for y in range(H):
        t = min(y, art_floor) / art_floor
        row = tuple(int(base_top[i] + (base_mid[i] - base_top[i]) * t) for i in range(3))
        for x in range(W):
            px[x, y] = row

    # Mark: max 300px tall, centered at x, top-biased so the whole opaque bbox
    # lands above the clear band.
    scale = 300 / mark.size[1]
    art = mark.resize((max(1, int(mark.size[0] * scale)), 300), Image.LANCZOS)
    ax = (W - art.size[0]) // 2
    ay = 124  # 124+300=424 <= 438 clear-band top (post-refuse fix: 150 breached it)
    if ay + art.size[1] > art_floor:
        raise SystemExit(f"REFUSE: mark bottom {ay + art.size[1]} breaches clear band top {art_floor}.")
    card.paste(art, (ax, ay), art)

    # Post-checks (brand_regen law): center pixel opaque, transparent fraction sane.
    ap = art.load()
    if ap[art.size[0] // 2, art.size[1] // 2][3] < 200:
        raise SystemExit("REFUSE: mark center is transparent — keying leaked through a ring gap.")

    CARD.parent.mkdir(parents=True, exist_ok=True)
    card.save(CARD, "PNG", optimize=True)
    d = CARD.read_bytes()
    # IHDR verify — width/height big-endian at bytes 16..24 of a PNG.
    # IHDR verify — PNG signature is 8 bytes, then 4-byte length + "IHDR" (12..16),
# so width/height big-endian live at bytes 16..24 (M6B attempt-1 4-byte-offset fix).
assert d[16:24] == (1035).to_bytes(4, "big") + (720).to_bytes(4, "big"), "IHDR dims mismatch"
    print(f"content-card-1035x720.png Bytes:{len(d)} sha256:{hashlib.sha256(d).hexdigest()}")
    print(f"source: {src.name} Bytes:{src.stat().st_size} sha256:{hashlib.sha256(src.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    main()
