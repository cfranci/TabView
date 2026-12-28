#!/usr/bin/env python3
"""Build a loadable non-production copy of the extension with a DEV or TEST framed icon.

Rule (CF): any non-production app/account icon carries a visible DEV or TEST border
frame; an unframed icon means production. The committed icon128.png stays unframed.

  scripts/build-env.py dev|test [--out DIR]   -> build/TabView-DEV (or -TEST), load unpacked
  scripts/build-env.py --inspect icon.png     -> JSON: size and the colors on the outer pixel ring

Needs Pillow (`pip install -r scripts/requirements.txt`; maintainer tool only, not in the store package).
"""
import json, shutil, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FILES = [
    "manifest.json",
    "manager.html",
    "manager.css",
    "icon128.png",
    "src/background.js",
    "src/background-providers.js",
    "src/background-sessions.js",
    "src/background-capture.js",
    "src/background-ai.js",
    "src/organize.js",
    "src/manager.js",
    "src/manager-render.js",
    "src/manager-dnd.js",
    "src/manager-settings.js",
    "src/manager-actions.js",
    "src/manager-sessions.js",
    "src/manager-ai.js",
    "src/manager-organize.js",
    "src/manager-init.js",
]
ENVS = {"dev": ("DEV", (255, 138, 0, 255)), "test": ("TEST", (30, 136, 229, 255))}  # orange, blue
BORDER, BAND = 10, 28  # border width and bottom label band height, in px of the 128px icon


def framed(src, label, color):
    im = Image.open(src).convert("RGBA")
    d = ImageDraw.Draw(im)
    w, h = im.size
    d.rectangle([0, 0, w - 1, h - 1], outline=color, width=BORDER)       # solid ring on all four edges
    d.rectangle([0, h - BAND, w - 1, h - 1], fill=color)                  # label band, bottom
    try:
        font = ImageFont.load_default(size=20)
    except TypeError:
        font = ImageFont.load_default()
    d.text((w // 2, h - BAND // 2), label, fill=(255, 255, 255, 255), font=font, anchor="mm")
    return im


def ring_colors(path):
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    px = im.load()
    ring = {px[x, y] for x in range(w) for y in (0, h - 1)} | {px[x, y] for y in range(h) for x in (0, w - 1)}
    return {"size": [w, h], "edge_colors": sorted("#%02x%02x%02x%02x" % c for c in ring)}


def build(env, out):
    label, color = ENVS[env]
    out = Path(out)
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    for f in FILES:
        (out / f).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / f, out / f)
    m = json.loads((out / "manifest.json").read_text())
    m["name"] = f"TabView ({label})"
    (out / "manifest.json").write_text(json.dumps(m, indent=2) + "\n")
    framed(ROOT / "icon128.png", label, color).save(out / "icon128.png")
    return out


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == "--inspect":
        print(json.dumps(ring_colors(a[1])))
    elif a and a[0] in ENVS:
        out = a[a.index("--out") + 1] if "--out" in a else ROOT / "build" / f"TabView-{ENVS[a[0]][0]}"
        print("built", build(a[0], out))
    else:
        sys.exit(__doc__)
