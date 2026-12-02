"""M5 item 2 (owner 12-02): regenerate brand rasters from the OFFICIAL shield artwork.
No hand-coded PIL shapes - this only crops/pads/resizes the real file.
Usage: python scripts/brand_regen.py [path/to/shield_official.png]
"""
import sys, hashlib, pathlib
from PIL import Image
src = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path.home() / "agent-bench/tanda-sync/docs/assets/shield_official.png"
if not src.exists():
    raise SystemExit(f"BLOCKED: official artwork not at {src} - no fabricated brand art (owner law).")
im = Image.open(src).convert("RGBA")
bbox = im.getchannel("A").getbbox()  # transparent tight crop
im = im.crop(bbox)
w, h = im.size
side = max(w, h)
canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
canvas.paste(im, ((side - w) // 2, (side - h) // 2), im)  # centered square, transparent
pub = pathlib.Path(__file__).resolve().parent.parent / "public" / "brand"
for name, px in [("navbar-mark.png", 144), ("pwa-192.png", 192), ("pwa-512.png", 512), ("apple-touch-icon.png", 180)]:
    out = pub / name
    canvas.resize((px, px), Image.LANCZOS).save(out, "PNG", optimize=True)
    d = out.read_bytes()
    print(f"{name} Bytes:{len(d)} sha256:{hashlib.sha256(d).hexdigest()}")
