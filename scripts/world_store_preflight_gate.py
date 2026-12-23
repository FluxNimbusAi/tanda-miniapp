#!/usr/bin/env python3
"""World Store preflight gate for the 1035x720 content card and store docs.

Checks (fail closed, exit 1 on any violation):
  1. store-assets/content_card_1035x720.png dims are exactly 1035x720.
  2. Zero text metadata chunks (tEXt, iTXt, zTXt) in the PNG.
  3. Rows 438 to 720 max luminance <= 90 (the 282 px clear band at @3x).
  4. vercel.json ignoreCommand <= 256 chars.
  5. STORE_ASSETS.md sha256 parity with the committed card bytes.
"""
import hashlib
import json
import pathlib
import struct
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
CARD = ROOT / "store-assets" / "content_card_1035x720.png"
DOCS = ROOT / "store-assets" / "STORE_ASSETS.md"
VERCEL = ROOT / "vercel.json"
MAX_LUM = 90
BAND_TOP = 438
IGNORE_CMD_MAX = 256
TEXT_CHUNKS = ("tEXt", "iTXt", "zTXt")


def fail(msg):
    print(f"FAIL: {msg}")
    sys.exit(1)


def png_text_chunks(path):
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        fail("card is not a PNG file")
    pos = 8
    found = []
    while pos + 8 <= len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        ctype = data[pos + 4:pos + 8].decode("ascii", "replace")
        if ctype in TEXT_CHUNKS:
            found.append(ctype)
        pos += 12 + length
        if ctype == "IEND":
            break
    return found


def main():
    if not CARD.exists():
        fail(f"missing {CARD}")
    chunks = png_text_chunks(CARD)
    if chunks:
        fail(f"text metadata chunks present: {chunks}")
    from PIL import Image
    img = Image.open(CARD)
    if img.size != (1035, 720):
        fail(f"card dims {img.size} != (1035, 720)")
    gray = img.convert("L")
    band = gray.crop((0, BAND_TOP, 1035, 720))
    hist = band.histogram()
    max_lum = max(i for i, count in enumerate(hist) if count)
    if max_lum > MAX_LUM:
        fail(f"rows {BAND_TOP} to 720 max luminance {max_lum} > {MAX_LUM}")
    vercel = json.loads(VERCEL.read_text(encoding="utf-8"))
    ign = vercel.get("ignoreCommand", "")
    if len(ign) > IGNORE_CMD_MAX:
        fail(f"vercel.json ignoreCommand {len(ign)} chars > {IGNORE_CMD_MAX}")
    digest = hashlib.sha256(CARD.read_bytes()).hexdigest()
    docs_text = DOCS.read_text(encoding="utf-8")
    if digest not in docs_text:
        fail(f"STORE_ASSETS.md does not carry the card sha256 {digest}")
    print(json.dumps({
        "ok": True,
        "dims": list(img.size),
        "text_metadata_chunks": 0,
        "band_rows": f"{BAND_TOP}..720",
        "max_lum": max_lum,
        "max_lum_bound": MAX_LUM,
        "ignore_command_chars": len(ign),
        "ignore_command_max": IGNORE_CMD_MAX,
        "sha256": digest,
        "docs_parity": True,
    }))


if __name__ == "__main__":
    main()
