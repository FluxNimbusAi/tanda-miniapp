"""M5 item 2 (owner 12-02): regenerate brand rasters from the OFFICIAL shield artwork.
No hand-coded PIL shapes - this only keys, crops, pads and resizes the REAL file.
JPEG sources have no alpha: connected near-background regions flood-keyed from the
edges (the enclosed shield interior is protected by the outline ring, thresh 14).
Usage: python scripts/brand_regen.py [path/to/shield_official.(jpg|png)]
"""
import sys, hashlib, pathlib
from PIL import Image, ImageDraw, ImageFilter
DEFAULT = [pathlib.Path.home() / "agent-bench/tanda-sync/docs/assets/shield_official.jpg",
           pathlib.Path.home() / "agent-bench/tanda-sync/docs/assets/shield_official.png"]
src = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else next((p for p in DEFAULT if p.exists()), DEFAULT[0])
if not src.exists():
    raise SystemExit(f"BLOCKED: official artwork not at {src} - no fabricated brand art (owner law).")
im = Image.open(src).convert("RGBA")
SENT = (255, 0, 255, 255)
if im.getchannel("A").getextrema() == (255, 255):  # opaque source (JPEG/PNG no-alpha): edge-key the background
    w, h = im.size
    for xy in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (0, h // 2), (w - 1, h // 2), (w // 2, h - 1)]:
        ImageDraw.floodfill(im, xy, SENT, thresh=24)  # 24: swallows JPEG ringing at the blue rim
    px = im.load()
    mask = Image.new("L", (w, h))
    mp = mask.load()
    for y in range(h):
        for x in range(w):
            mp[x, y] = 0 if px[x, y] == SENT else 255
    mask = mask.filter(ImageFilter.GaussianBlur(0.8))  # anti-aliased rim, no charcoal halo
    im.putalpha(mask)
bbox = im.getchannel("A").getbbox()  # transparent tight crop
im = im.crop(bbox)
w, h = im.size
side = max(w, h)
canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
canvas.paste(im, ((side - w) // 2, (side - h) // 2), im)  # centered square, transparent
pub = pathlib.Path(__file__).resolve().parent.parent / "public" / "brand"
def on_dark(size):  # installed-icon law: opaque dark #0a0e14 field, shield centered
    field = Image.new("RGBA", (size, size), (10, 14, 20, 255))
    art = canvas.resize((int(size * 0.82), int(size * 0.82)), Image.LANCZOS)
    off = (size - art.size[0]) // 2
    field.paste(art, (off, off), art)
    return field
for name, px_ in [("navbar-mark.png", 144), ("pwa-192.png", 192), ("pwa-512.png", 512), ("apple-touch-icon.png", 180)]:
    out = pub / name
    img = canvas.resize((px_, px_), Image.LANCZOS) if name == "navbar-mark.png" else on_dark(px_)
    img.save(out, "PNG", optimize=True)
    d = out.read_bytes()
    print(f"{name} Bytes:{len(d)} sha256:{hashlib.sha256(d).hexdigest()}")
print(f"source: {src.name} Bytes:{src.stat().st_size} sha256:{hashlib.sha256(src.read_bytes()).hexdigest()}")
